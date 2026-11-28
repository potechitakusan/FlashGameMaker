import { boardDimensions, closeTrail, makeBoard } from './territory-model.js';
import { sfx } from './sound.js';
import { boardCard, connectTouch, el, loop, statRow } from './ui.js';

export function mount({ config, area, status, signal, palette, isRunning, baseUrl, finish }) {
  const { settings, width, height } = config;
  const { columns, rows } = boardDimensions(width, height);
  const board = makeBoard(columns, rows, settings.mask);
  const { claimed, targetCells } = board;
  const canvasWidth = Math.min(540, width);
  const canvasHeight = Math.round(canvasWidth * height / width);
  const { card, canvas, ctx } = boardCard('territory-board', canvasWidth, canvasHeight, 'イラスト陣取りの盤面', 'CAPTURE FIELD', 'なぞって線を引く');
  const stats = statRow(status, ['キャラ確保率', '目標', '残り回数']);
  const controls = el('div', 'play-controls');
  area.append(card, controls);
  const image = new Image();
  image.src = baseUrl;
  const unitX = canvas.width / columns;
  const unitY = canvas.height / rows;
  const origin = { x: Math.floor(columns / 2), y: rows - 1 };
  let x = origin.x;
  let y = origin.y;
  let anchor = origin;
  let lives = settings.lives;
  let captured = 0;
  let drawing = false;
  let swipe = null;
  const trail = new Set();
  const hazards = Array.from({ length: settings.hazards }, (_, index) => ({
    x: columns * (.30 + .4 * (index + 1) / (settings.hazards + 1)), y: rows * (.32 + (index % 2) * .28),
    dx: settings.hazardSpeed * (index % 2 ? -1 : 1), dy: settings.hazardSpeed * (.42 + index * .13),
  }));

  function update() { stats(`${Math.floor(100 * captured / targetCells)}%`, `${settings.targetPercent}%`, lives); }

  function toggleDrawing() {
    if (trail.size) return;
    drawing = !drawing;
    paintButton.classList.toggle('paint-on', drawing);
    paintButton.setAttribute('aria-pressed', String(drawing));
  }

  // Buttons and keys leave claimed ground only while drawing is switched on, so a slip along the border
  // does not start a line. A swipe is a deliberate direction, so it switches drawing on by itself.
  function move(dx, dy, startsLine = false) {
    const tx = x + dx;
    const ty = y + dy;
    if (tx < 0 || ty < 0 || tx >= columns || ty >= rows) return;
    const index = ty * columns + tx;
    if (trail.has(index)) return;
    if (!claimed[index] && !drawing) {
      if (!startsLine) return;
      toggleDrawing();
    }
    x = tx;
    y = ty;
    if (claimed[index]) {
      if (trail.size) {
        captured = closeTrail(board, trail, hazards);
        trail.clear();
        toggleDrawing();
        update();
        sfx('reveal');
        if (100 * captured >= settings.targetPercent * targetCells) finish(true, `キャラクターの ${Math.floor(100 * captured / targetCells)}% を確保しました。`);
      }
      anchor = { x, y };
      return;
    }
    trail.add(index);
  }

  const moves = [
    ['←', '左', -1, 0, 'ArrowLeft'], ['↑', '上', 0, -1, 'ArrowUp'], ['↓', '下', 0, 1, 'ArrowDown'], ['→', '右', 1, 0, 'ArrowRight'],
  ].map(([icon, label, dx, dy, key]) => ({ icon, label, act: () => move(dx, dy), repeat: 90, keys: [key] }));
  const buttons = connectTouch(controls, [...moves, { icon: '✎', label: '描線', act: toggleDrawing, keys: [' '] }], isRunning, signal);
  const paintButton = buttons[4];
  paintButton.setAttribute('aria-pressed', 'false');
  controls.append(el('p', 'hint', '盤面をなぞるか、描線を押してボタンで線を引きます。'));
  update();

  // The marker follows the finger's travel one cell at a time, wherever on the board the finger is.
  canvas.addEventListener('pointerdown', event => {
    if (!isRunning() || event.button !== 0) return;
    canvas.setPointerCapture(event.pointerId);
    swipe = { id: event.pointerId, x: event.clientX, y: event.clientY };
  }, { signal });
  canvas.addEventListener('pointermove', event => {
    if (!swipe || event.pointerId !== swipe.id || !isRunning()) return;
    const unit = Math.max(10, canvas.clientWidth / columns);
    while (swipe && !signal.aborted) {
      const dx = event.clientX - swipe.x;
      const dy = event.clientY - swipe.y;
      const horizontal = Math.abs(dx) >= Math.abs(dy);
      const sign = Math.sign(horizontal ? dx : dy);
      if (Math.abs(horizontal ? dx : dy) < unit) break;
      // Each step restarts the other axis, so a slanted drag does not add up to a stray turn.
      swipe = horizontal ? { ...swipe, x: swipe.x + sign * unit, y: event.clientY } : { ...swipe, x: event.clientX, y: swipe.y + sign * unit };
      move(horizontal ? sign : 0, horizontal ? 0 : sign, true);
    }
  }, { signal });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, event => { if (event.pointerId === swipe?.id) swipe = null; }, { signal });
  }

  function blocked(tx, ty) { return tx < 0 || tx >= columns || ty < 0 || ty >= rows || claimed[Math.floor(ty) * columns + Math.floor(tx)]; }

  function step(delta) {
    for (const enemy of hazards) {
      const tx = enemy.x + enemy.dx * delta;
      const ty = enemy.y + enemy.dy * delta;
      if (blocked(tx, enemy.y)) enemy.dx *= -1;
      else enemy.x = tx;
      if (blocked(enemy.x, ty)) enemy.dy *= -1;
      else enemy.y = ty;
      if (!trail.has(Math.floor(enemy.y) * columns + Math.floor(enemy.x))) continue;
      trail.clear();
      toggleDrawing();
      ({ x, y } = anchor);
      // The finger has to touch down again, so the lost line is not redrawn by the same swipe.
      swipe = null;
      lives--;
      sfx('hurt');
      update();
      if (!lives) finish(false, `キャラクターの ${Math.floor(100 * captured / targetCells)}% を確保しました。`);
      break;
    }
  }

  function draw() {
    ctx.fillStyle = palette.field;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (image.complete && image.naturalWidth) ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#090c1d82';
    for (let index = 0; index < claimed.length; index++) {
      if (!claimed[index]) ctx.fillRect(index % columns * unitX, Math.floor(index / columns) * unitY, unitX + .24, unitY + .24);
    }
    ctx.strokeStyle = '#fff3';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i < columns; i++) { ctx.moveTo(i * unitX, 0); ctx.lineTo(i * unitX, canvas.height); }
    for (let i = 1; i < rows; i++) { ctx.moveTo(0, i * unitY); ctx.lineTo(canvas.width, i * unitY); }
    ctx.stroke();
    ctx.fillStyle = palette.signal;
    for (const index of trail) ctx.fillRect((index % columns + .17) * unitX, (Math.floor(index / columns) + .17) * unitY, unitX * .66, unitY * .66);
    for (const enemy of hazards) {
      ctx.save();
      ctx.translate(enemy.x * unitX, enemy.y * unitY);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = palette.danger;
      ctx.shadowBlur = 12;
      ctx.shadowColor = palette.danger;
      ctx.fillRect(-unitX * .34, -unitY * .34, unitX * .68, unitY * .68);
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc((x + .5) * unitX, (y + .5) * unitY, Math.max(4, unitX * .42), 0, Math.PI * 2);
    ctx.fillStyle = palette.signal;
    ctx.strokeStyle = palette.field;
    ctx.fill();
    ctx.stroke();
  }

  return loop(step, draw, signal);
}
