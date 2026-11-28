import { sfx } from './sound.js';
import { boardCard, button, connectTouch, el, loop, statRow } from './ui.js';

const width = 8;
const height = 14;
const boardWidth = 224;
const boardHeight = 392;
const cross = [[1, 0], [0, 1], [1, 1], [2, 1], [1, 2]];
const softLine = Array.from({ length: cross.length }, (_, y) => [0, y]);
const shapes = [
  [[0, 0], [1, 0]], [[0, 0], [0, 1], [1, 1]], [[0, 0], [1, 0], [2, 0]],
  [[0, 0], [1, 0], [1, 1], [1, 2]], [[0, 0], [1, 0], [0, 1], [1, 1]],
  cross, [[0, 0], [1, 0], [2, 0], [0, 1], [2, 1]],
];

export function clearLines(rows, columns = width) {
  const remaining = rows.filter(row => !row.every(Boolean));
  const lines = rows.length - remaining.length;
  return { lines, rows: [...Array.from({ length: lines }, () => Array(columns).fill(0)), ...remaining] };
}

// The landed column always has five empty cells. Each lower row can fill sideways into supported gaps.
export function softLanding(rows, column, bottom, direction) {
  const placement = [];
  let filledBelow = new Set();
  for (let y = bottom; placement.length < softLine.length; y--) {
    const row = rows[y];
    const below = rows[y + 1];
    const filled = new Set([column]);
    placement.push([column, y]);
    for (const step of [direction, -direction]) {
      for (let x = column + step; x >= 0 && x < row.length && placement.length < softLine.length; x += step) {
        if (row[x] || (below && !below[x] && !filledBelow.has(x))) break;
        placement.push([x, y]);
        filled.add(x);
      }
    }
    filledBelow = filled;
  }
  return placement;
}

export function mount({ config, area, status, signal, palette, isRunning, makeGallery, finish }) {
  const settings = config.settings;
  const stats = statRow(status, ['消したライン', '目標の帯', '報酬の表示']);
  const { card, canvas, ctx } = boardCard('play-blocks', boardWidth * 2, boardHeight * 2, '落ちものパズルの盤面', '8 × 14', 'LINE FIELD');
  ctx.scale(2, 2);
  const aside = el('div', 'blocks-aside');
  const gallery = makeGallery();
  const next = boardCard('next-piece', 144, 56, '次の2ピース', 'NEXT', '次の2個');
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
  const upcoming = [drawPiece(), drawPiece()];
  let current;
  let cleared = 0;
  let opened = 0;
  let streak = 0;
  let combo = 0;
  let clock = 0;
  let flash = 0;
  let slow = 0;
  let rescueUsed = false;
  let softUses = 2;
  const softenButton = button('secondary', '軟体化', soften);
  const softStatus = el('span', 'hint');
  softStatus.setAttribute('role', 'status');
  const softControls = el('div', 'soft-controls');
  softControls.append(softenButton, softStatus);
  const notice = el('p', 'hint play-notice');
  notice.setAttribute('role', 'status');
  function drawPiece() {
    if (!bag.length) bag = shapes.map((_, index) => index);
    const [index] = bag.splice(Math.floor(Math.random() * bag.length), 1);
    const shape = shapes[index];
    return { shape, isCross: shape === cross, color: index % palette.pieces.length + 1 };
  }
  function spawn() {
    current = { ...upcoming.shift(), x: 3, y: 0 };
    upcoming.push(drawPiece());
    clock = 0;
    updateSoftControls();
    if (!fits(current)) finish(false, `${cleared} ラインを消しました。`, { progress: 100 * opened / settings.lines, misses: 1, combo });
    else if (!rescueUsed && cells.slice(0, 4).some(row => row.some(Boolean))) {
      rescueUsed = true;
      slow = 5;
      notice.textContent = '緊急スロー・落下がゆっくり';
    }
  }

  function fits({ shape, x, y }) {
    return shape.every(([dx, dy]) => x + dx >= 0 && x + dx < width && y + dy >= 0 && y + dy < height && !cells[y + dy][x + dx]);
  }

  function move(x, y) {
    const copy = { ...current, x: current.x + x, y: current.y + y };
    if (!fits(copy)) return false;
    current = copy;
    updateSoftControls();
    if (x) sfx('move');
    return true;
  }

  function softCandidate() {
    if (!softUses || !current.isCross || current.softDirection) return;
    // Keep the centre column and its existing three cells when extending the cross.
    for (let y = Math.max(0, current.y - 2); y <= current.y; y++) {
      const candidate = { ...current, shape: softLine, x: current.x + 1, y, softDirection: -1 };
      if (fits(candidate)) return candidate;
    }
  }

  function updateSoftControls() {
    const candidate = softCandidate();
    softenButton.disabled = !candidate;
    let text = `残り${softUses}回`;
    if (current.softDirection) text += `・${current.softDirection < 0 ? '左' : '右'}優先（回転で切替）`;
    else if (softUses && current.isCross && !candidate) text += '・縦5マスの空きが必要';
    else if (softUses && !current.isCross) text += '・十字ピース専用';
    if (softStatus.textContent !== text) softStatus.textContent = text;
  }

  function soften() {
    if (!isRunning()) return;
    const candidate = softCandidate();
    if (!candidate) return;
    current = candidate;
    softUses--;
    updateSoftControls();
    sfx('turn');
  }

  function rotate() {
    if (current.softDirection) {
      current.softDirection *= -1;
      updateSoftControls();
      sfx('turn');
      return;
    }
    const maxY = Math.max(...current.shape.map(([, y]) => y));
    const shape = current.shape.map(([x, y]) => [maxY - y, x]);
    const option = [0, -1, 1, -2, 2].map(offset => ({ ...current, shape, x: current.x + offset })).find(fits);
    if (option) {
      current = option;
      updateSoftControls();
      sfx('turn');
    }
  }

  function landingCells(y) {
    if (current.softDirection) return softLanding(cells, current.x, y + softLine.length - 1, current.softDirection);
    return current.shape.map(([dx, dy]) => [current.x + dx, y + dy]);
  }

  function stat() {
    const amount = `${Math.floor(100 * opened / settings.lines)}%`;
    stats(cleared, settings.lines, amount);
    gallery.progress.textContent = amount;
    fill.style.width = amount;
  }

  function lock() {
    const color = current.softDirection ? -current.color : current.color;
    for (const [x, y] of landingCells(current.y)) cells[y][x] = color;
    const result = clearLines(cells);
    cells = result.rows;
    const before = opened;
    cleared += result.lines;
    streak = result.lines ? streak + 1 : 0;
    combo = Math.max(combo, streak, result.lines);
    const bonus = Number(result.lines > 1) + Number(streak > 1);
    opened = Math.min(settings.lines, opened + result.lines + bonus);
    if (opened === settings.lines) {
      finish(true, `${cleared} ラインを消し、絵を完成させました。`, { progress: 100, misses: Number(rescueUsed), combo });
      return;
    }
    for (let index = before; index < opened; index++) void gallery.reveal(index);
    if (result.lines) flash = .28;
    sfx(result.lines ? 'reveal' : 'drop', Math.max(streak, result.lines));
    stat();
    spawn();
  }

  function descend() { if (!move(0, 1)) lock(); }

  function drawCell(context, x, y, size, color, opacity = 1, soft = false) {
    context.globalAlpha = opacity;
    context.fillStyle = color;
    context.beginPath();
    context.roundRect(x + 2, y + 2, size - 4, size - 4, 4);
    context.fill();
    context.fillStyle = '#ffffff65';
    context.fillRect(x + 5, y + 5, size - 10, 2);
    if (soft) {
      context.fillStyle = '#231828';
      context.font = 'bold 15px system-ui, sans-serif';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText('軟', x + size / 2, y + size / 2);
    }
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
      if (color) drawCell(ctx, x * unit, y * unit, unit, palette.pieces[Math.abs(color) - 1], 1, color < 0);
    }));
    let ghost = current.y;
    while (fits({ ...current, y: ghost + 1 })) ghost++;
    const color = palette.pieces[current.color - 1];
    for (const [x, y] of landingCells(ghost)) drawCell(ctx, x * unit, y * unit, unit, color, .26);
    for (const [x, y] of current.shape) {
      drawCell(ctx, (current.x + x) * unit, (current.y + y) * unit, unit, color, 1, Boolean(current.softDirection));
    }
    next.ctx.fillStyle = palette.field;
    next.ctx.fillRect(0, 0, next.canvas.width, next.canvas.height);
    if (flash > 0) {
      ctx.fillStyle = palette['field-text'];
      ctx.globalAlpha = flash * 2;
      ctx.fillRect(0, 0, boardWidth, boardHeight);
      ctx.globalAlpha = 1;
    }
    upcoming.forEach(({ shape, color: index }, position) => {
      const w = Math.max(...shape.map(([x]) => x)) + 1;
      const h = Math.max(...shape.map(([, y]) => y)) + 1;
      for (const [x, y] of shape) drawCell(next.ctx, 36 + position * 72 + (x - w / 2) * 14, 28 + (y - h / 2) * 14, 14, palette.pieces[index - 1]);
    });
  }

  connectTouch(controls, [
    { icon: '←', label: '左', act: () => move(-1, 0), repeat: 115, keys: ['ArrowLeft'] },
    { icon: '→', label: '右', act: () => move(1, 0), repeat: 115, keys: ['ArrowRight'] },
    { icon: '⤾', label: '回転', act: rotate, keys: ['ArrowUp', 'x', 'X'] },
    { icon: '↓', label: '落下', act: descend, repeat: 90, keys: ['ArrowDown'] },
    { icon: '⇣', label: '一気に落下', act: () => { while (move(0, 1)) { /* Find the last valid row. */ } lock(); }, keys: [' '] },
  ], isRunning, signal);
  controls.append(softControls, el('p', 'hint', '同時消し・連続消しで報酬の帯が余分に開きます。'), notice);
  spawn();
  stat();
  return loop(delta => {
    flash = Math.max(0, flash - delta);
    slow = Math.max(0, slow - delta);
    if (!slow && notice.textContent) notice.textContent = '';
    clock += delta * 1000;
    if (clock >= Math.max(160, settings.speedMs - cleared * settings.speedupMs) * (slow ? 1.6 : 1)) {
      clock = 0;
      descend();
    }
  }, draw, signal);
}
