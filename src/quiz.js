import { sfx } from './sound.js';
import { button, el, statRow } from './ui.js';

export function quizWon(correct, settings) {
  if (settings.minimumCorrect !== undefined) return correct >= settings.minimumCorrect;
  return correct * 100 > settings.rate * (settings.count ?? settings.questions.length);
}

// Each level asks the next `count` questions and wraps around when the list runs out.
export function pickQuestions({ questions, count }, level) {
  return Array.from({ length: count }, (_, index) => questions[(level * count + index) % questions.length]);
}

export function mount({ config, area, status, isRunning, level, makeGallery, finish }) {
  const { settings } = config;
  const questions = pickQuestions(settings, level);
  let index = 0;
  let correct = 0;
  const stats = statRow(status, ['問題', '正答', 'クリア条件']);
  const layout = el('div', 'quiz-layout');
  const card = el('section', 'quiz-card');
  const gallery = makeGallery();
  gallery.progress.hidden = true;
  layout.append(gallery.element, card);
  area.append(layout);
  const goal = settings.minimumCorrect === undefined ? `>${settings.rate}%` : `≥${settings.minimumCorrect} 問`;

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
      if (right) correct++;
      players[selected].classList.add(right ? 'right' : 'wrong');
      players[selected].firstChild.textContent = right ? '○' : '×';
      verdict.textContent = right ? '正解！' : '不正解…';
      sfx(right ? 'good' : 'bad');
      stats(`${index + 1} / ${questions.length}`, correct, goal);
      skip.hidden = true;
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
    const skip = button('secondary', 'スキップ', () => { if (isRunning()) next(); });
    actions.append(skip, submit);
    card.replaceChildren(el('span', 'eyebrow', `QUESTION ${String(index + 1).padStart(2, '0')}`), el('h2', '', question.text), choices, verdict, actions);
  }

  function next() {
    index++;
    if (index >= questions.length) finish(quizWon(correct, settings), `${questions.length} 問中 ${correct} 問正解しました。`);
    else render();
  }
  render();
}
