import { rotationGrid } from './catalog.js';
import { puzzleView, randomInt } from './puzzle-ui.js';
import { el, loop } from './ui.js';
import { sfx } from './sound.js';

// Only unlocked tiles can form the next group. A previous group must not turn
// every neighbouring tile back into a one-tile tap-until-it-stops puzzle.
export function rotationGroup(angles, fixed, cols, start) {
  if (angles[start] !== 0 || fixed.has(start)) return [];
  const group = new Set([start]);
  for (const i of group) {
    const x = i % cols;
    const neighbors = [i - cols, i + cols];
    if (x > 0) neighbors.push(i - 1);
    if (x + 1 < cols) neighbors.push(i + 1);
    for (const n of neighbors) {
      if (angles[n] === 0 && !fixed.has(n)) group.add(n);
    }
  }
  return group.size >= 4 ? [...group] : [];
}

export function mount(ctx) {
  const { config } = ctx, { level } = config.settings;
  const [cols, rows] = rotationGrid(level);
  const view = puzzleView(ctx, ['固定した枚数', '回転', level === 3 ? '残り時間' : 'レベル'], '向きをそろえて4枚つなごう');
  view.grid(cols);
  view.layout.classList.add('rotation-layout');
  const frame = view.layout.querySelector('.illustration');
  frame.append(view.board);
  view.board.classList.add('rotation-board');
  view.board.style.gridTemplateRows = 'repeat(' + rows + ', 1fr)';
  const fixed = new Set(config.fixedTiles);
  const angles = config.regions.map((_, i) => fixed.has(i) ? 0 : level === 1 ? [1, 3][randomInt(2)] : 1 + randomInt(3));
  const total = angles.length;
  const minTurns = angles.reduce((n, a) => n + (4 - a) % 4, 0);
  let remaining = 18 + minTurns * 1.5 + (total - fixed.size) * .6;
  let turns = 0, ready = false;
  const base = frame.querySelector('.base');
  const guide = el('figure', 'rotation-guide'), preview = el('img');
  preview.src = ctx.baseUrl; preview.alt = '絵の正しい向き'; preview.draggable = false;
  guide.append(preview, el('figcaption', '', '見本'));
  view.panel.prepend(guide);
  const cells = angles.map((_, i) => {
    const cell = view.action('', () => turn(i), 'rotation-cell');
    cell.setAttribute('aria-label', (Math.floor(i / cols) + 1) + '行' + (i % cols + 1) + '列を回す');
    cell.append(el('canvas'));
    return cell;
  });
  view.board.append(...cells);
  function update() { view.stats(fixed.size + ' / ' + total, turns, level === 3 ? Math.ceil(remaining) + ' 秒' : level); }
  function paint(i) {
    const cell = cells[i], angle = angles[i];
    cell.disabled = fixed.has(i);
    if (cell.disabled) { view.reveal(i); return; }
    const region = config.regions[i], canvas = cell.firstElementChild;
    canvas.width = region.width; canvas.height = region.height;
    const brush = canvas.getContext('2d');
    brush.scale(canvas.width, canvas.height);
    brush.translate(.5, .5); brush.rotate(angle * Math.PI / 2);
    brush.drawImage(base, region.left, region.top, region.width, region.height, -.5, -.5, 1, 1);
  }
  function win() { ctx.finish(true, total + '枚の絵が完成しました。', { progress: 100, misses: 0 }); }
  function turn(i) {
    if (!ready || fixed.has(i)) return;
    turns++;
    angles[i] = (angles[i] + 1) % 4;
    // An edge or a pre-locked flat region can leave islands of fewer than four.
    if (angles.every(angle => angle === 0)) return win();
    const group = rotationGroup(angles, fixed, cols, i);
    if (group.length) {
      for (const index of group) { fixed.add(index); paint(index); }
      sfx('reveal');
      view.note.textContent = group.length + '枚を固定！ 残りも見本の向きにそろえよう。';
    } else {
      paint(i);
      sfx('turn');
    }
    update();
  }
  const retry = view.action('画像を読み直す', () => { base.src = ctx.baseUrl; void prepare(); }, 'secondary');
  view.panel.append(retry);
  async function prepare() {
    retry.hidden = true;
    try {
      await base.decode();
      if (ctx.signal.aborted) return;
      angles.forEach((_, i) => paint(i));
      ready = true;
      view.note.textContent = '上下左右に4枚以上つながると固定。最後は残り全部の向きをそろえます。';
      if (fixed.size === total) win();
    } catch {
      if (!ctx.signal.aborted) { view.note.textContent = '基本画像を読み込めませんでした'; retry.hidden = false; }
    }
  }
  update(); void prepare();
  return loop(dt => {
    if (!ready || level < 3) return;
    remaining = Math.max(0, remaining - dt); update();
    if (!remaining) ctx.finish(false, fixed.size + '枚固定しました。時間切れです。', { progress: 100 * fixed.size / total, misses: 1 });
  }, () => {}, ctx.signal);
}
