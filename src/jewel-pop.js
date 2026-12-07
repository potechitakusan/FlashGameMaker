import { puzzleView, randomInt, range } from './puzzle-ui.js';
import { sfx } from './sound.js';

const cols = 6, rows = 8, goal = 39;
const faces = ['◆', '●', '▲', '✦', '⬢'];
export function jewelGroup(board, index) {
  const color = board[index];
  if (color == null) return [];
  const group = [index], found = new Set(group);
  for (const cell of group) {
    const x = cell % cols;
    for (const next of [x > 0 ? cell - 1 : -1, x < cols - 1 ? cell + 1 : -1, cell - cols, cell + cols]) {
      if (board[next] === color && !found.has(next)) { found.add(next); group.push(next); }
    }
  }
  return group;
}
export function dropJewels(board, group) {
  group.forEach(i => { board[i] = null; });
  for (let x = 0; x < cols; x++) {
    const column = range(rows).map(y => board[y * cols + x]).filter(c => c !== null);
    for (let y = rows - 1; y >= 0; y--) board[y * cols + x] = column.pop() ?? null;
  }
}
export function mount(ctx) {
  const colors = ctx.config.settings.level + 2;
  const view = puzzleView(ctx, ['開いたマス', 'スコア', '最大同時消し'], '同じ宝石をまとめて消そう');
  view.grid(cols);
  view.board.classList.add('jewel-board');
  const aspect = ctx.config.width / ctx.config.height;
  if (aspect >= .55 && aspect <= 1.3) {
    view.layout.classList.add('jewel-picture');
    view.layout.querySelector('.illustration').append(view.board);
  }
  const opened = new Set();
  const dealt = new Set();
  let board, score = 0, best = 0;
  const cells = range(48).map(i => view.action('', () => pop(i), 'gem'));
  view.board.append(...cells);
  function refill() {
    board = range(48).map(() => randomInt(colors));
    const fresh = range(48).find(i => !opened.has(i));
    const partner = fresh % cols === 5 ? fresh - 1 : fresh + 1;
    board[partner] = board[fresh];
    // Keep the playable pair while cycling through alternative layouts on a collision.
    while (dealt.has(board.join(','))) {
      for (let i = 0; i < board.length; i++) {
        if (i === fresh || i === partner) continue;
        board[i] = (board[i] + 1) % colors;
        if (board[i] !== 0) break;
      }
    }
    dealt.add(board.join(','));
  }
  function paint() {
    cells.forEach((cell, i) => {
      const c = board[i];
      cell.disabled = c === null;
      cell.dataset.color = c ?? '';
      cell.classList.toggle('opened', opened.has(i));
      cell.textContent = faces[c] ?? '';
      cell.setAttribute('aria-label', (i + 1) + '番 ' + (faces[c] ?? '空き'));
    });
    view.stats(opened.size + ' / ' + goal, score, best);
  }
  function pop(index) {
    const group = jewelGroup(board, index);
    if (group.length < 2) { view.note.textContent = '上下左右に同じ形がつながった場所を選んでください'; return; }
    for (const i of group) { opened.add(i); view.reveal(i); }
    best = Math.max(best, group.length);
    score += group.length ** 2;
    sfx('reveal', group.length);
    if (opened.size >= goal) return ctx.finish(true, opened.size + 'マス開放・最大' + best + '個同時消し。', { progress: 100, combo: best, misses: 0 });
    dropJewels(board, group);
    view.note.textContent = group.length + '個消去　＋' + group.length ** 2 + '点';
    if (!board.some((_, i) => !opened.has(i) && jewelGroup(board, i).length >= 2)) {
      refill();
      view.note.textContent += '　新しい宝石を補充しました';
    }
    paint();
    group.forEach(i => cells[i].animate?.([{ filter: 'brightness(1.8)', transform: 'scale(.8)' }, { filter: 'none', transform: 'scale(1)' }], { duration: 210 }));
  }
  refill();
  paint();
  view.note.textContent = '初めて消した場所の絵が開きます';
}
