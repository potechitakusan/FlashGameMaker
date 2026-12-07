import { puzzleView, range, randomInt, shuffled } from './puzzle-ui.js';
import { sfx } from './sound.js';

function hasThreeTileSolution(numbers, target) {
  for (let a = 0; a < numbers.length - 2; a++) {
    for (let b = a + 1; b < numbers.length - 1; b++) {
      if (numbers.includes(target - numbers[a] - numbers[b], b + 1)) return true;
    }
  }
  return false;
}

export function sumQuestion(level, target = level === 1 ? 10 : 12 + randomInt(14), seenHands = new Set()) {
  if (level === 1) {
    const first = 1 + randomInt(9);
    const tiles = [first, 10 - first, ...range(3).map(() => 1 + randomInt(9))];
    const handKey = last => [...tiles, last].sort((a, b) => a - b).join(',');
    // Nine possible last tiles give nine different hands; at most seven were dealt.
    const last = shuffled(range(9).map(i => i + 1)).find(n => !seenHands.has(handKey(n)));
    seenHands.add(handKey(last));
    return { target, numbers: shuffled([...tiles, last]), maxPicks: 2 };
  }
  const negative = -1 - randomInt(5);
  const useNegative = level === 3 && randomInt(2) === 0;
  const third = useNegative ? negative : randomInt(2) ? 2 + randomInt(Math.min(6, target - 7)) : 0;
  const low = Math.max(3, 1 - third), high = Math.min(13, target - 1, target - third - 3);
  const first = low + randomInt(high - low + 1);
  const numbers = [first, target - first - third];
  if (third) numbers.push(third);
  if (level === 3 && !useNegative) numbers.push(negative);
  while (numbers.length < (level === 2 ? 7 : 9)) numbers.push(1 + randomInt(Math.min(14, target - 1)));
  return { target, numbers: shuffled(numbers), maxPicks: hasThreeTileSolution(numbers, target) ? 3 : 2 };
}
export function sumDeck(level) {
  const targets = level === 1 ? Array(8).fill(10) : shuffled(range(14).map(i => i + 12)).slice(0, 8);
  const hands = new Set();
  return targets.map(target => sumQuestion(level, target, hands));
}
export function mount(ctx) {
  const { level } = ctx.config.settings;
  const deck = sumDeck(level), rounds = deck.length;
  const view = puzzleView(ctx, ['お題', '正解', '選択中の合計'], '');
  view.grid(3, { digits: true });
  view.board.classList.add('sum-board');
  let question, selected, buttons, solved = 0, misses = 0;
  const reset = view.action('選択をリセット', () => {
    selected.clear();
    update();
    view.note.textContent = '選択を取り消しました';
  }, 'secondary');
  view.board.after(reset);
  function update() {
    const sum = [...selected].reduce((n, i) => n + question.numbers[i], 0);
    view.stats((solved + misses + 1) + ' / ' + rounds, solved + ' 問', sum);
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', selected.has(i)));
    reset.disabled = selected.size === 0;
    return sum;
  }
  function choose(index) {
    if (selected.has(index)) selected.delete(index);
    else selected.add(index);
    const sum = update();
    if (selected.size < 2) {
      view.note.textContent = selected.size ? '次の数字を選んでください' : '選択を取り消しました';
      return;
    }
    const correct = sum === question.target;
    if (!correct && selected.size < question.maxPicks) {
      view.note.textContent = 'あと1枚選ぶか、選択をリセットできます';
      return;
    }
    if (correct) {
      solved++;
      sfx('good');
      view.progress(3 * solved);
    } else {
      misses++;
      sfx('bad');
    }
    if (solved + misses === rounds) {
      const rate = solved / rounds * 100;
      return ctx.finish(rate > 60, rounds + '問中' + solved + '問正解（正答率 ' + rate + '%）', { progress: rate, misses });
    }
    deal(correct ? '正解！ 次のお題です' : '前のお題は ' + question.target + '、選んだ合計は ' + sum + '。次のお題です');
  }
  function deal(message) {
    question = deck[solved + misses];
    selected = new Set();
    view.prompt.textContent = '合計 ' + question.target + ' を作ろう（' + question.maxPicks + '枚まで）';
    buttons = question.numbers.map((n, i) => view.action(n, () => choose(i)));
    view.board.replaceChildren(...buttons);
    view.note.textContent = message;
    update();
  }
  deal('8問中5問正解でクリア');
}
