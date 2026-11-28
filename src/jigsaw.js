import { jigsawColumns, jigsawRows } from './catalog.js';
import { sfx } from './sound.js';
import { button, el, loop, statRow } from './ui.js';

const pieceCount = jigsawColumns * jigsawRows;
const turnMs = 7000;
const hintMs = 2000;
const timeoutLimit = 5;
const pieces = Array.from({ length: pieceCount }, (_, index) => index);

export function dealJigsaw(unfilled, previous, random = Math.random) {
  const targets = unfilled.length > 1 ? unfilled.filter(index => index !== previous?.target) : unfilled;
  const target = targets[Math.floor(random() * targets.length)];
  const pool = pieces.filter(index => index !== target);
  const decoys = Array.from({ length: 3 }, () => pool.splice(Math.floor(random() * pool.length), 1)[0]);
  if (previous?.choices.includes(target) && decoys.every(index => previous.choices.includes(index))) {
    const fresh = pool.filter(index => !previous.choices.includes(index));
    decoys[2] = fresh[Math.floor(random() * fresh.length)];
  }
  const choices = [...decoys];
  choices.splice(Math.floor(random() * 4), 0, target);
  return { target, choices, removed: decoys.slice(0, 2) };
}

export function mount({ config, area, status, signal, isRunning, baseUrl, openPart, finish }) {
  const { width, height } = config;
  const stats = statRow(status, ['完成ピース', '残り時間', 'タイムアウト']);
  const timer = status.querySelector('.stat:nth-child(2) strong');
  const layout = el('section', 'jigsaw-layout');
  const frame = el('div', 'jigsaw-frame');
  frame.style.setProperty('--jigsaw-columns', jigsawColumns);
  frame.style.setProperty('--jigsaw-rows', jigsawRows);
  frame.style.setProperty('--jigsaw-ratio', width / height);
  frame.setAttribute('role', 'img');
  frame.setAttribute('aria-label', '4列6段のパズル盤面');
  const base = el('img', 'jigsaw-base');
  base.alt = '';
  base.draggable = false;
  base.src = baseUrl;
  const cells = pieces.map(() => el('div', 'jigsaw-cell'));
  frame.append(base, ...cells);
  const clock = el('div', 'jigsaw-clock');
  const fill = el('span');
  clock.setAttribute('aria-hidden', 'true');
  clock.append(fill);
  const prompt = el('p', 'jigsaw-prompt', '赤枠に合うピースを選んでください');
  const options = el('div', 'jigsaw-options');
  options.setAttribute('role', 'group');
  options.setAttribute('aria-label', 'ピースの選択肢');
  const notice = el('p', 'jigsaw-notice');
  notice.setAttribute('role', 'status');
  const retry = button('secondary', 'ピースを読み直す', () => { if (isRunning()) void loadTurn(); });
  retry.hidden = true;
  layout.append(clock, frame, prompt, options, notice, retry);
  area.append(layout);

  const urls = new Map();
  const unfilled = new Set(pieces);
  let timeouts = 0;
  let combo = 0;
  let streak = 0;
  let turn;
  let buttons = [];
  let ready = false;
  let deadline = null;
  let timeLeft = turnMs;

  function update() {
    stats(`${pieceCount - unfilled.size} / ${pieceCount}`, ready ? `${Math.ceil(timeLeft / 1000)} 秒` : '—', `${timeouts} / ${timeoutLimit}`);
    timer.classList.toggle('jigsaw-urgent', ready && timeLeft <= hintMs);
    clock.classList.toggle('jigsaw-urgent', ready && timeLeft <= hintMs);
    fill.style.transform = `scaleX(${ready ? timeLeft / turnMs : 0})`;
  }

  function tile(url) {
    const image = el('img', 'jigsaw-tile');
    image.alt = '';
    image.draggable = false;
    image.src = url;
    return image;
  }

  function loadPiece(index) {
    if (!urls.has(index)) {
      const loading = openPart(index).then(async url => {
        signal.throwIfAborted();
        const image = tile(url);
        await image.decode();
        return url;
      }).catch(error => {
        urls.delete(index);
        throw error;
      });
      urls.set(index, loading);
    }
    return urls.get(index);
  }

  function syncClock() {
    if (!ready) return;
    if (isRunning()) deadline ??= performance.now() + timeLeft;
    else if (deadline !== null) {
      timeLeft = Math.max(0, deadline - performance.now());
      deadline = null;
    }
  }

  async function loadTurn(message = '') {
    retry.hidden = true;
    notice.textContent = 'ピースを準備中…';
    const current = turn;
    buttons = current.choices.map((_, slot) => {
      const choice = button('jigsaw-choice', undefined, () => select(current, slot));
      choice.disabled = true;
      choice.setAttribute('aria-label', `ピース ${slot + 1}`);
      choice.append(el('span', 'jigsaw-number', slot + 1));
      return choice;
    });
    options.replaceChildren(...buttons);
    try {
      const [pictures] = await Promise.all([Promise.all(current.choices.map(loadPiece)), base.decode()]);
      if (signal.aborted || turn !== current) return;
      buttons.forEach((choice, slot) => {
        choice.prepend(tile(pictures[slot]));
        choice.disabled = false;
      });
      cells[current.target].classList.add('jigsaw-target');
      frame.setAttribute('aria-label', `赤枠は上から${Math.floor(current.target / jigsawColumns) + 1}段目、左から${current.target % jigsawColumns + 1}列目`);
      ready = true;
      syncClock();
      notice.textContent = message;
      update();
    } catch {
      if (signal.aborted || turn !== current) return;
      notice.textContent = 'ピースを読み込めませんでした。';
      retry.hidden = false;
    }
  }

  function next(message) {
    if (turn) cells[turn.target].classList.remove('jigsaw-target');
    turn = dealJigsaw([...unfilled], turn);
    timeLeft = turnMs;
    update();
    void loadTurn(message);
  }

  function conclude(won) {
    const placed = pieceCount - unfilled.size;
    const score = won ? `${pieceCount}枚のピースで絵を完成させました。`
      : `タイムアウト${timeoutLimit}回でゲームオーバー。完成したピースは ${placed} / ${pieceCount} 枚です。`;
    finish(won, score, { progress: 100 * placed / pieceCount, misses: timeouts, combo });
  }

  function closeTurn() {
    ready = false;
    deadline = null;
    buttons.forEach(choice => { choice.disabled = true; });
  }

  function updateClock() {
    if (!ready || deadline === null) return;
    timeLeft = Math.max(0, deadline - performance.now());
    if (timeLeft === 0) {
      closeTurn();
      streak = 0;
      timeouts++;
      sfx('bad');
      if (timeouts === timeoutLimit) conclude(false);
      else next('時間切れ。出題が切り替わりました。');
      return;
    }
    if (timeLeft <= hintMs) {
      buttons.forEach((choice, slot) => {
        if (!choice.disabled && turn.removed.includes(turn.choices[slot])) {
          choice.disabled = true;
          choice.classList.add('jigsaw-removed');
        }
      });
    }
    update();
  }

  function select(current, slot) {
    if (!isRunning() || !ready || turn !== current) return;
    updateClock();
    if (!ready || turn !== current || buttons[slot].disabled) return;
    const choice = buttons[slot];
    closeTurn();
    if (current.choices[slot] !== current.target) {
      streak = 0;
      sfx('bad');
      next('違うピースです。出題が切り替わりました。');
      return;
    }
    cells[current.target].append(tile(choice.querySelector('img').src));
    cells[current.target].classList.add('jigsaw-filled');
    unfilled.delete(current.target);
    combo = Math.max(combo, ++streak);
    sfx('reveal', streak);
    if (!unfilled.size) conclude(true);
    else next('正解！');
  }

  document.addEventListener('keydown', event => {
    if (!event.repeat && !event.altKey && !event.ctrlKey && !event.metaKey && /^[1-4]$/.test(event.key)) select(turn, Number(event.key) - 1);
  }, { signal });
  document.addEventListener('visibilitychange', syncClock, { signal });
  const pause = loop(updateClock, () => {}, signal);
  next();
  return value => { syncClock(); pause(value); };
}
