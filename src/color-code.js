import { puzzleView, range, randomInt, shuffled } from './puzzle-ui.js';
import { el, loop } from './ui.js';
import { sfx } from './sound.js';

const rgb = channels => 'rgb(' + channels.join(',') + ')';
export function colorPoints(level, target, guess) {
  const error = target.reduce((sum, channel, i) => sum + Math.abs(channel - guess[i]), 0);
  return Math.max(0, (level === 1 ? 50 : 100) - error);
}
export function colorQuestion(level, special = randomInt(3)) {
  const target = range(3).map(() => (1 + randomInt(14)) * 17);
  const enabled = range(3).map(i => level === 1 ? i === special : i !== special);
  for (const i of range(3)) {
    if (!enabled[i]) target[i] = level === 3 ? 64 * (1 + randomInt(3)) : randomInt(2) * 255;
  }
  const guess = target.map((value, i) => enabled[i] ? 136 : value);
  // At least one slider must move; avoid granting full marks for the initial shade.
  if (enabled.every((on, i) => !on || Math.abs(guess[i] - target[i]) < 51)) {
    const i = enabled.indexOf(true);
    target[i] = target[i] < 136 ? 51 : 221;
  }
  return { target, guess, enabled };
}
export function mount(ctx) {
  const { level } = ctx.config.settings;
  const view = puzzleView(ctx, ['お題', '残り時間', '合計得点'], 'お題と同じ色を作ろう');
  const pair = el('div', 'color-pair');
  function swatch(label) {
    const box = el('div', 'swatch'), ink = el('span');
    box.append(ink, el('b', '', label));
    pair.append(box);
    return ink;
  }
  const reference = swatch('お題'), sample = swatch('あなたの色');
  const bars = el('div', 'color-bars');
  const comparison = el('div', 'color-comparison');
  const channels = ['R', 'G', 'B'], specials = shuffled(range(3));
  const submit = view.action('この色で決定', () => {
    if (!reviewing) mark();
    else if (turn < 3) next();
    else ctx.finish(total > 100, '3問の合計は ' + total + ' 点（目標101点）です。', { progress: Math.min(100, total / 101 * 100), misses: Number(total <= 100) });
  }, 'primary');
  view.board.append(pair, bars, comparison, submit);
  let question, sliders, elapsed, reviewing, total = 0, turn = 0;
  function update() {
    sample.style.backgroundColor = rgb(question.guess);
    for (const input of sliders) {
      input.nextElementSibling.textContent = input.value;
    }
    view.stats(turn + ' / 3', reviewing ? '—' : Math.ceil(7 - elapsed) + ' 秒', total + ' 点');
  }
  function next() {
    turn++;
    elapsed = 0;
    reviewing = false;
    question = colorQuestion(level, specials.pop());
    comparison.hidden = true;
    bars.hidden = false;
    reference.style.backgroundColor = rgb(question.target);
    bars.replaceChildren();
    sliders = channels.map((name, i) => {
      const row = el('label'), input = el('input');
      const adjustableMiddle = level === 3 && question.enabled[i];
      input.type = 'range'; input.min = adjustableMiddle ? 17 : 0; input.max = adjustableMiddle ? 238 : 255;
      input.step = question.enabled[i] ? 17 : 1;
      input.value = question.guess[i]; input.disabled = !question.enabled[i];
      input.style.backgroundColor = ['#ff0000', '#00ff00', '#0000ff'][i];
      input.setAttribute('aria-label', name);
      input.addEventListener('input', () => {
        if (!ctx.isRunning() || reviewing || !question.enabled[i]) return;
        question.guess[i] = Number(input.value);
        update();
      });
      row.append(el('b', '', name), input, el('output'));
      if (!question.enabled[i]) {
        row.classList.add('color-fixed');
        input.setAttribute('aria-label', name + ' 固定');
        const badge = el('span', 'fixed-badge', '固定');
        row.append(badge);
      }
      bars.append(row);
      return input;
    });
    submit.textContent = 'この色で決定';
    submit.classList.remove('color-next');
    view.note.textContent = '3問で101点以上・1問' + (level === 1 ? 50 : 100) + '点満点';
    update();
  }
  function mark() {
    if (reviewing) return;
    reviewing = true;
    const points = colorPoints(level, question.target, question.guess);
    total += points;
    sfx(points ? 'good' : 'bad');
    view.progress(Math.min(23, total * 24 / 101));
    sliders.forEach(input => { input.disabled = true; });
    const hex = values => '#' + values.map(n => n.toString(16).padStart(2, '0')).join('').toUpperCase();
    const difference = question.guess.map((n, i) => n - question.target[i]);
    const table = el('table');
    table.setAttribute('aria-label', '正解と回答の色の比較');
    function row(label, values, heading = false) {
      const tr = el('tr'), th = el('th', '', label);
      th.scope = heading ? 'col' : 'row';
      tr.append(th, ...values.map(value => el(heading ? 'th' : 'td', '', value)));
      table.append(tr);
    }
    row('色', [...channels, 'HEX'], true);
    row('正解', [...question.target, hex(question.target)]);
    row('回答', [...question.guess, hex(question.guess)]);
    row('回答 − 正解', [...difference.map(n => n > 0 ? '+' + n : n), '—']);
    comparison.replaceChildren(table);
    comparison.hidden = false;
    bars.hidden = true;
    submit.textContent = turn === 3 ? '結果を見る' : '次のお題へ';
    submit.classList.add('color-next');
    view.note.textContent = 'このお題は ' + points + ' 点。3問合計101点以上でクリア';
    update();
  }
  view.key(event => {
    if (event.key === 'Enter' && document.activeElement !== submit && !document.activeElement?.closest('button')) {
      event.preventDefault();
      submit.click();
    }
  });
  next();
  return loop(dt => {
    if (reviewing) return;
    elapsed += dt;
    if (elapsed >= 7) mark();
    else view.stats(turn + ' / 3', Math.ceil(7 - elapsed) + ' 秒', total + ' 点');
  }, () => {}, ctx.signal);
}
