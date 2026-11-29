import { sfx } from './sound.js';
import { button, el, statRow } from './ui.js';

export function quizWon(correct, settings) {
  if (settings.minimumCorrect !== undefined) return correct >= settings.minimumCorrect;
  return correct * 100 > settings.rate * (settings.count ?? settings.questions.length);
}

function shuffled(items, random) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

export function pickQuestions({ questions, count, answered }, random = Math.random) {
  const available = questions.map((_, number) => number).filter(number => !answered?.has(number));
  return shuffled(available, random).slice(0, count).map(number => {
    const question = questions[number];
    const order = shuffled(question.choices.map((_, index) => index), random);
    return { ...question, number, choices: order.map(index => question.choices[index]), answer: order.indexOf(question.answer) };
  });
}

// A set bit represents a correct answer at that question's position in the bank.
// Large banks use several cookies to keep each value within the browser's size limit.
const questionsPerCookie = 12000;

export function quizProgress(size, { read, write, remove }) {
  const parts = Math.ceil(size / questionsPerCookie);
  const threshold = Math.ceil(size * 4 / 5);
  function load(part) {
    try { return atob(read(part) ?? '').slice(0, questionsPerCookie / 8); } catch { return ''; }
  }

  function reset() {
    for (let part = 0; part < parts; part++) remove(part);
  }

  function answered() {
    const solved = new Set();
    for (let part = 0; part < parts; part++) {
      const bytes = load(part);
      for (let byte = 0; byte < bytes.length; byte++) {
        const value = bytes.charCodeAt(byte);
        if (!value) continue;
        for (let bit = 0; bit < 8; bit++) {
          const number = part * questionsPerCookie + byte * 8 + bit;
          if (number < size && (value & (1 << bit))) solved.add(number);
        }
      }
    }
    if (solved.size >= threshold) {
      reset();
      solved.clear();
    }
    return solved;
  }

  function remember(number) {
    const solved = answered();
    if (solved.has(number)) return;
    if (solved.size + 1 >= threshold) {
      reset();
      return;
    }
    const part = Math.floor(number / questionsPerCookie);
    const offset = number % questionsPerCookie;
    const byte = Math.floor(offset / 8);
    const bytes = load(part).padEnd(byte + 1, '\0');
    const updated = String.fromCharCode(bytes.charCodeAt(byte) | (1 << (offset % 8)));
    write(part, btoa(bytes.slice(0, byte) + updated + bytes.slice(byte + 1)));
  }

  return { answered, remember };
}

export function mount({ config, area, status, isRunning, makeGallery, finish, baseUrl, quizStorage, signal }) {
  const { settings } = config;
  const progress = quizStorage && quizProgress(settings.questions.length, quizStorage);
  const questions = pickQuestions({ ...settings, answered: progress?.answered() });
  const goalSettings = { count: questions.length, rate: settings.rate,
    minimumCorrect: settings.minimumCorrect === undefined ? undefined : Math.min(settings.minimumCorrect, questions.length) };
  let index = 0;
  let correct = 0;
  let streak = 0;
  let combo = 0;
  let help = settings.initialHelp ? 1 : 0;
  let rescueUsed = false;
  const threshold = settings.helpStreak ?? 3;
  const stats = statRow(status, ['問題', '正答', 'クリア条件']);
  const layout = el('div', 'quiz-layout');
  const card = el('section', 'quiz-card');
  const gallery = makeGallery();
  gallery.progress.hidden = true;
  layout.append(gallery.element, card);
  area.append(layout);
  const goal = goalSettings.minimumCorrect === undefined ? `>${goalSettings.rate}%` : `≥${goalSettings.minimumCorrect} 問`;

  function picture(region) {
    if (!region) return null;
    const [x, y, w, h] = region;
    const image = new Image();
    const canvas = el('canvas', 'quiz-crop');
    canvas.width = Math.max(1, Math.round(w * config.width));
    canvas.height = Math.max(1, Math.round(h * config.height));
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', '問題に使うイラストの拡大部分');
    image.addEventListener('load', () => {
      canvas.getContext('2d').drawImage(image, x * image.naturalWidth, y * image.naturalHeight, w * image.naturalWidth, h * image.naturalHeight,
        0, 0, canvas.width, canvas.height);
    }, { once: true, signal });
    image.src = baseUrl;
    return canvas;
  }

  function render() {
    stats(`${index + 1} / ${questions.length}`, correct, goal);
    const question = questions[index];
    let selected = -1;
    let judged = false;
    const choices = el('div', 'choices');
    const verdict = el('p', 'verdict');
    verdict.setAttribute('role', 'status');
    const actions = el('div', 'control-row');
    const submit = button('primary', '回答を確定', () => {
      if (!isRunning()) return;
      if (judged) return next();
      // Only the chosen answer is marked, so a replay still has something to solve.
      judged = true;
      const right = selected === question.answer;
      if (right) {
        progress?.remember(question.number);
        correct++;
        combo = Math.max(combo, ++streak);
        if (streak % threshold === 0) help = 1;
      } else streak = 0;
      players[selected].classList.add(right ? 'right' : 'wrong');
      players[selected].firstChild.textContent = right ? '○' : '×';
      verdict.textContent = right ? (streak % threshold === 0 && index + 1 < questions.length ? '正解！ ヘルプを獲得しました。' : '正解！') : '不正解…';
      sfx(right ? 'good' : 'bad', streak);
      stats(`${index + 1} / ${questions.length}`, correct, goal);
      skip.hidden = true;
      hint.hidden = true;
      submit.textContent = index + 1 < questions.length ? '次の問題へ' : '結果を見る';
    });
    submit.disabled = true;
    const players = question.choices.map((choice, offset) => {
      const item = button('choice', undefined, () => {
        if (!isRunning() || judged) return;
        selected = offset;
        players.forEach((element, i) => element.setAttribute('aria-pressed', String(i === selected)));
        submit.disabled = false;
        sfx('tap');
      });
      item.setAttribute('aria-pressed', 'false');
      item.append(el('span', 'choice-letter', String.fromCharCode(65 + offset)), el('span', '', choice));
      choices.append(item);
      return item;
    });
    const skip = button('secondary', 'スキップ', () => { if (isRunning()) { streak = 0; next(); } });
    const hint = button('secondary', '選択肢を2つにする', () => {
      if (!isRunning() || judged || !help) return;
      const alternative = players.findIndex((_, option) => option !== question.answer);
      players.forEach((item, option) => { item.hidden = option !== question.answer && option !== alternative; });
      if (players[selected]?.hidden) {
        players[selected].setAttribute('aria-pressed', 'false');
        selected = -1;
        submit.disabled = true;
      }
      help = 0;
      hint.hidden = true;
      sfx('tap');
    });
    hint.hidden = !help || question.choices.length < 3;
    actions.append(hint, skip, submit);
    card.replaceChildren(...[el('span', 'eyebrow', `QUESTION ${String(index + 1).padStart(2, '0')}`), el('h2', '', question.text),
      picture(question.imageRegion), choices, verdict, actions].filter(Boolean));
  }

  function next() {
    index++;
    if (index >= questions.length) finish(quizWon(correct, goalSettings), `${questions.length} 問中 ${correct} 問正解しました。`,
      { progress: 100 * correct / questions.length, misses: questions.length - correct, combo });
    else {
      const remaining = questions.length - index;
      if (!help && !rescueUsed && index > correct && quizWon(correct + remaining, goalSettings) && !quizWon(correct + remaining - 1, goalSettings)) {
        rescueUsed = true;
        help = 1;
      }
      render();
    }
  }
  render();
}
