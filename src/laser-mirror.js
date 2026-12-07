import { puzzleView, randomInt, range, shuffled } from './puzzle-ui.js';
import { el, loop } from './ui.js';
import { sfx } from './sound.js';

// Directions run clockwise from east. A slash swaps east/north and west/south.
const dx = [1, 0, -1, 0], dy = [0, 1, 0, -1];
const cols = 4, rows = 6;
const labels = { rising: '右上がりの鏡', falling: '右下がりの鏡', source: '発射口・右向き', goal: '受光器', star: '星', block: '障害物', empty: '空きマス', warp: 'ワープ' };
const reflected = (dir, mirror) => mirror === '/' ? 3 - dir : dir ^ 1;
function neighbor(i, dir, cols, rows) {
  const x = i % cols + dx[dir], y = Math.floor(i / cols) + dy[dir];
  return x < 0 || x >= cols || y < 0 || y >= rows ? -1 : y * cols + x;
}
export function laserTrace(board, mirrors) {
  const { cols, rows, start, goal, stones, stars, warps = [] } = board;
  const path = [], seen = new Set(), touched = new Set();
  let i = start, dir = 0, warped = false;
  while (i >= 0 && !stones.includes(i) && !seen.has(i * 4 + dir)) {
    seen.add(i * 4 + dir);
    if (i === start && path.length) break;
    const incoming = i === start ? null : (dir + 2) % 4;
    const entrance = warps.indexOf(i);
    if (entrance >= 0) {
      path.push({ i, incoming, dir: null });
      i = warps[1 - entrance];
      path.push({ i, incoming: null, dir });
      warped = true;
      i = neighbor(i, dir, cols, rows);
      continue;
    }
    if (mirrors[i]) dir = reflected(dir, mirrors[i]);
    if (stars.includes(i)) touched.add(i);
    path.push({ i, incoming, dir: i === goal ? null : dir });
    if (i === goal) return { path, won: touched.size === stars.length && (!warps.length || warped), stars: touched.size };
    i = neighbor(i, dir, cols, rows);
  }
  return { path, won: false, stars: touched.size };
}
function tryLaserDeal(level, startRow) {
  const turns = level === 1 ? 3 : 4;
  const starCount = level === 1 ? 0 : 2;
  const stoneCount = level === 1 ? 2 : 3, extraMirrors = level === 1 ? 1 : 2;
  const warpAt = level === 3 ? 1 + randomInt(turns - 1) : -1;
  const start = startRow * cols;
  // Grow a simple path first; place walls and false mirrors only outside its cells.
  function grow(i, dir, left, visited, mirrors, warps) {
    const straight = [];
    for (let n = neighbor(i, dir, cols, rows); n >= 0 && !visited.includes(n); n = neighbor(n, dir, cols, rows)) straight.push(n);
    if (!straight.length) return null;
    if (left === warpAt && !warps.length) {
      for (const offset of shuffled(range(straight.length))) {
        const entry = straight[offset];
        const prefix = [...visited, ...straight.slice(0, offset + 1)];
        for (const exit of shuffled(range(cols * rows))) {
          const across = Math.abs(exit % cols - entry % cols), down = Math.abs(Math.floor(exit / cols) - Math.floor(entry / cols));
          if (prefix.includes(exit) || across + down < 2 || (dir % 2 === 0 ? down : across) === 0) continue;
          const result = grow(exit, dir, left, [...prefix, exit], mirrors, [entry, exit]);
          if (result) return result;
        }
      }
      return null;
    }
    if (!left) {
      const goal = straight.at(-1);
      const length = visited.length + straight.length;
      if (length < turns + 2 + warps.length + starCount || length > cols * rows - stoneCount - extraMirrors) return null;
      return neighbor(goal, dir, cols, rows) < 0 ? { goal, route: [...visited, ...straight], solution: mirrors, warps } : null;
    }
    for (const offset of shuffled(range(straight.length))) {
      const corner = straight[offset];
      for (const mirror of shuffled(['/', '\\'])) {
        const result = grow(corner, reflected(dir, mirror), left - 1, [...visited, ...straight.slice(0, offset + 1)], { ...mirrors, [corner]: mirror }, warps);
        if (result) return result;
      }
    }
    return null;
  }
  const { goal, route, solution, warps } = grow(start, 0, turns, [start], {}, []);
  const spare = shuffled(range(cols * rows).filter(i => !route.includes(i)));
  const stones = spare.splice(0, stoneCount);
  const stars = shuffled(route.filter(i => i !== goal && i !== start && !solution[i] && !warps.includes(i))).slice(0, starCount);
  const mirrors = { ...solution };
  for (const i of spare.slice(0, extraMirrors)) solution[i] = mirrors[i] = randomInt(2) ? '/' : '\\';
  const board = { start, goal, cols, rows, stones, stars, solution, mirrors, warps: shuffled(warps) };
  // At most six mirrors. Measure the shortest distance to *any* winning orientation
  // so that a shortcut cannot turn an advanced puzzle into a single lucky tap.
  const positions = Object.keys(mirrors), masks = range(2 ** positions.length);
  const apply = mask => positions.forEach((i, bit) => { mirrors[i] = mask & (1 << bit) ? '/' : '\\'; });
  const distances = masks.map(() => Infinity), queue = [];
  for (const mask of masks) {
    apply(mask);
    if (laserTrace(board, mirrors).won) { distances[mask] = 0; queue.push(mask); }
  }
  for (const mask of queue) for (let bit = 0; bit < positions.length; bit++) {
    const other = mask ^ (1 << bit);
    if (distances[other] === Infinity) { distances[other] = distances[mask] + 1; queue.push(other); }
  }
  const target = level + 1;
  const candidates = masks.filter(mask => distances[mask] === target);
  if (!candidates.length) return null;
  apply(candidates[randomInt(candidates.length)]);
  return board;
}
export function laserDeal(level, startRow = 1 + randomInt(rows - 2)) {
  let board;
  do {
    board = tryLaserDeal(level, startRow);
  } while (!board);
  return board;
}
export function mount(ctx) {
  const { level } = ctx.config.settings;
  const view = puzzleView(ctx, ['クリア', '星', '回転'], '矢印の光をピンクの受光器へ');
  const goalRounds = 3;
  const startRows = shuffled(range(rows - 2).map(i => i + 1));
  let board, cells, solved = 0, turns = 0, successTime = 0;
  view.grid(cols);
  view.board.classList.add('laser-board');
  view.board.style.setProperty('--laser-pieces', 'url("' + ctx.assetUrl('images/laser-pieces.webp') + '")');
  function paint() {
    const trace = laserTrace(board, board.mirrors);
    const paths = cells.map(() => new Set());
    trace.path.forEach(({ i, incoming, dir }) => {
      if (incoming !== null) paths[i].add(incoming);
      if (dir !== null) paths[i].add(dir);
    });
    cells.forEach((cell, i) => {
      const lit = paths[i].size > 0;
      cell.classList.toggle('lit', lit);
      let piece = 'empty';
      if (board.mirrors[i]) piece = board.mirrors[i] === '/' ? 'rising' : 'falling';
      else if (i === board.start) piece = 'source';
      else if (i === board.goal) piece = 'goal';
      else if (board.stars.includes(i)) piece = 'star';
      else if (board.stones.includes(i)) piece = 'block';
      else if (board.warps.includes(i)) piece = 'warp';
      cell.dataset.piece = piece;
      cell.replaceChildren(...[...paths[i]].map(dir => el('i', 'ray d' + dir)));
      if (piece === 'warp') cell.append(el('span', 'laser-warp', labels.warp));
      else if (piece !== 'empty') cell.append(el('span', 'laser-icon'));
      cell.setAttribute('aria-label', (i + 1) + '番 ' + labels[piece]);
    });
    view.stats(solved + ' / ' + goalRounds, trace.stars + ' / ' + board.stars.length, turns);
    return trace.won;
  }
  function turn(i) {
    if (successTime > 0) return;
    board.mirrors[i] = board.mirrors[i] === '/' ? '\\' : '/';
    turns++; sfx('turn');
    if (!paint()) return;
    solved++; view.progress(solved * 8); sfx('reveal');
    successTime = 1;
    view.board.classList.add('laser-solved');
    cells.forEach(cell => { cell.disabled = true; });
    view.stats(solved + ' / ' + goalRounds, board.stars.length + ' / ' + board.stars.length, turns);
    view.note.textContent = '正解！ 受光器に光が届きました';
  }
  function deal() {
    view.board.classList.remove('laser-solved');
    board = laserDeal(level, startRows.pop());
    cells = range(board.cols * board.rows).map(i => {
      const tile = view.action('', () => turn(i), 'laser-cell');
      tile.disabled = !board.mirrors[i];
      return tile;
    });
    view.board.replaceChildren(...cells);
    view.note.textContent = ['光が当たっている鏡から回してみよう', '星を2つ通して受光器へ', '星2つとワープを通して受光器へ。どちらのワープに入っても、もう片方から同じ向きに光が出ます。'][level - 1];
    paint();
  }
  deal();
  return loop(dt => {
    if (successTime <= 0) return;
    successTime -= dt;
    if (successTime > 0) return;
    if (solved === goalRounds) ctx.finish(true, '3枚の盤面に光を通しました。', { progress: 100, misses: 0 });
    else deal();
  }, () => {}, ctx.signal);
}
