import { sfx } from './sound.js';
import { boardCard, connectTouch, el, loop, statRow } from './ui.js';

const width = 8;
const height = 14;
const boardWidth = 224;
const boardHeight = 392;
const shapes = [
  [[0, 0], [1, 0]], [[0, 0], [0, 1], [1, 1]], [[0, 0], [1, 0], [2, 0]],
  [[0, 0], [1, 0], [1, 1], [1, 2]], [[0, 0], [1, 0], [0, 1], [1, 1]],
  [[1, 0], [0, 1], [1, 1], [2, 1], [1, 2]], [[0, 0], [1, 0], [2, 0], [0, 1], [2, 1]],
];

export function clearLines(rows, columns = width) {
  const remaining = rows.filter(row => !row.every(Boolean));
  const lines = rows.length - remaining.length;
  return { lines, rows: [...Array.from({ length: lines }, () => Array(columns).fill(0)), ...remaining] };
}

export function mount({ config, area, status, signal, palette, isRunning, makeGallery, finish }) {
  const settings = config.settings;
  const stats = statRow(status, ['消したライン', '目標', '報酬の表示']);
  const { card, canvas, ctx } = boardCard('play-blocks', boardWidth * 2, boardHeight * 2, '落ちものパズルの盤面', '8 × 14', 'LINE FIELD');
  ctx.scale(2, 2);
  const aside = el('div', 'blocks-aside');
  const gallery = makeGallery();
  const next = boardCard('next-piece', 128, 56, '次のピース', 'NEXT', '次のピース');
  const progress = el('div', 'progress-card');
  const track = el('div', 'progress-track');
  const fill = el('div', 'progress-fill');
  track.append(fill);
  progress.append(el('span', 'controls-label', 'IMAGE PROGRESS'), track);
  gallery.caption.textContent = '報酬の変化';
  aside.append(gallery.element, next.card, progress);
  const body = el('div', 'blocks-layout');
  body.append(card, aside);
  const controls = el('div', 'play-controls');
  area.append(body, controls);

  let cells = Array.from({ length: height }, () => Array(width).fill(0));
  let bag = [];
  let upcoming = drawPiece();
  let current;
  let cleared = 0;
  let clock = 0;
  let flash = 0;
  function drawPiece() {
    if (!bag.length) bag = shapes.map((_, index) => index);
    const [index] = bag.splice(Math.floor(Math.random() * bag.length), 1);
    return { shape: shapes[index], color: index % palette.pieces.length + 1 };
  }
  function spawn() {
    current = { ...upcoming, x: 3, y: 0 };
    upcoming = drawPiece();
    clock = 0;
    if (!fits(current)) finish(false, `${cleared} ラインを消しました。`);
  }

  function fits({ shape, x, y }) {
    return shape.every(([dx, dy]) => x + dx >= 0 && x + dx < width && y + dy >= 0 && y + dy < height && !cells[y + dy][x + dx]);
  }

  function move(x, y) {
    const copy = { ...current, x: current.x + x, y: current.y + y };
    if (!fits(copy)) return false;
    current = copy;
    if (x) sfx('move');
    return true;
  }

  function rotate() {
    const maxY = Math.max(...current.shape.map(([, y]) => y));
    const shape = current.shape.map(([x, y]) => [maxY - y, x]);
    const option = [0, -1, 1, -2, 2].map(offset => ({ ...current, shape, x: current.x + offset })).find(fits);
    if (option) {
      current = option;
      sfx('turn');
    }
  }

  function stat() {
    const amount = `${Math.floor(100 * cleared / settings.lines)}%`;
    stats(cleared, settings.lines, amount);
    gallery.progress.textContent = amount;
    fill.style.width = amount;
  }

  function lock() {
    for (const [x, y] of current.shape) cells[current.y + y][current.x + x] = current.color;
    const result = clearLines(cells);
    cells = result.rows;
    const before = cleared;
    cleared = Math.min(settings.lines, cleared + result.lines);
    if (cleared === settings.lines) {
      finish(true, `${cleared} ラインを消し、絵を完成させました。`);
      return;
    }
    for (let index = before; index < cleared; index++) void gallery.reveal(index);
    if (result.lines) flash = .28;
    sfx(result.lines ? 'reveal' : 'drop');
    stat();
    spawn();
  }

  function descend() { if (!move(0, 1)) lock(); }

  function drawCell(context, x, y, size, color, opacity = 1) {
    context.globalAlpha = opacity;
    context.fillStyle = color;
    context.beginPath();
    context.roundRect(x + 2, y + 2, size - 4, size - 4, 4);
    context.fill();
    context.fillStyle = '#ffffff65';
    context.fillRect(x + 5, y + 5, size - 10, 2);
    context.globalAlpha = 1;
  }

  function draw() {
    const unit = boardWidth / width;
    ctx.fillStyle = palette.field;
    ctx.fillRect(0, 0, boardWidth, boardHeight);
    ctx.strokeStyle = palette.grid;
    ctx.globalAlpha = .52;
    ctx.beginPath();
    for (let x = 1; x < width; x++) { ctx.moveTo(x * unit, 0); ctx.lineTo(x * unit, boardHeight); }
    for (let y = 1; y < height; y++) { ctx.moveTo(0, y * unit); ctx.lineTo(boardWidth, y * unit); }
    ctx.stroke();
    ctx.globalAlpha = 1;
    cells.forEach((row, y) => row.forEach((color, x) => {
      if (color) drawCell(ctx, x * unit, y * unit, unit, palette.pieces[color - 1]);
    }));
    let ghost = current.y;
    while (fits({ ...current, y: ghost + 1 })) ghost++;
    const color = palette.pieces[current.color - 1];
    for (const [x, y] of current.shape) {
      drawCell(ctx, (current.x + x) * unit, (ghost + y) * unit, unit, color, .26);
      drawCell(ctx, (current.x + x) * unit, (current.y + y) * unit, unit, color);
    }
    next.ctx.fillStyle = palette.field;
    next.ctx.fillRect(0, 0, next.canvas.width, next.canvas.height);
    const previewWidth = Math.max(...upcoming.shape.map(([x]) => x)) + 1;
    const previewHeight = Math.max(...upcoming.shape.map(([, y]) => y)) + 1;
    if (flash > 0) {
      ctx.fillStyle = palette['field-text'];
      ctx.globalAlpha = flash * 2;
      ctx.fillRect(0, 0, boardWidth, boardHeight);
      ctx.globalAlpha = 1;
    }
    for (const [x, y] of upcoming.shape) drawCell(next.ctx, 64 + (x - previewWidth / 2) * 16, 28 + (y - previewHeight / 2) * 16, 16, palette.pieces[upcoming.color - 1]);
  }

  connectTouch(controls, [
    { icon: '←', label: '左', act: () => move(-1, 0), repeat: 115, keys: ['ArrowLeft'] },
    { icon: '→', label: '右', act: () => move(1, 0), repeat: 115, keys: ['ArrowRight'] },
    { icon: '⤾', label: '回転', act: rotate, keys: ['ArrowUp', 'x', 'X'] },
    { icon: '↓', label: '落下', act: descend, repeat: 90, keys: ['ArrowDown'] },
    { icon: '⇣', label: '一気に落下', act: () => { while (move(0, 1)) { /* Find the last valid row. */ } lock(); }, keys: [' '] },
  ], isRunning, signal);
  controls.append(el('p', 'hint', '同時に消したラインも1本ずつカウントします。'));
  spawn();
  stat();
  return loop(delta => {
    flash = Math.max(0, flash - delta);
    clock += delta * 1000;
    if (clock >= Math.max(160, settings.speedMs - cleared * settings.speedupMs)) {
      clock = 0;
      descend();
    }
  }, draw, signal);
}
