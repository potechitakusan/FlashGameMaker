import { tileColumns, tileCount, tileRows } from './catalog.js';
import { sfx } from './sound.js';
import { boardCard, el, heldKeys, loop, statRow } from './ui.js';

const width = 360;
const margin = 132;
const radius = 6;
const limit = (value, minimum, maximum) => Math.max(minimum, Math.min(maximum, value));

export function breakGoal(targetPercent) { return Math.max(1, Math.ceil(tileCount * targetPercent / 100)); }

// Pushes a ball out of a block and reports which side it struck. Returns null when they do not touch.
export function bounce(ball, left, top, right, bottom) {
  const nearX = limit(ball.x, left, right);
  const nearY = limit(ball.y, top, bottom);
  const dx = ball.x - nearX;
  const dy = ball.y - nearY;
  if (dx * dx + dy * dy >= radius * radius) return null;
  if (Math.abs(dx) > Math.abs(dy)) return { vx: Math.sign(dx) * Math.abs(ball.vx), vy: ball.vy };
  return { vx: ball.vx, vy: (dy ? Math.sign(dy) : -Math.sign(ball.vy)) * Math.abs(ball.vy) };
}

export function mount({ config, area, status, signal, palette, isRunning, baseUrl, openPart, finish }) {
  const { settings } = config;
  const picture = Math.round(width * config.height / config.width);
  const height = picture + margin;
  const density = 2;
  const { card, canvas, ctx } = boardCard('breaker-board', width * density, height * density, 'イラストブロック崩しの盤面', 'BRICK FIELD', 'なぞって移動');
  ctx.scale(density, density);
  const controls = el('div', 'play-controls');
  controls.append(el('p', 'hint', '盤面をなぞってバーを動かし、指を離すとボールを発射'));
  area.append(card, controls);
  const stats = statRow(status, ['報酬の表示', '目標', 'ボール']);
  const base = new Image();
  base.src = baseUrl;
  const cellWidth = width / tileColumns;
  const cellHeight = picture / tileRows;
  const goal = breakGoal(settings.targetPercent);
  const bricks = Array.from({ length: tileCount }, (_, index) => Math.floor(index / tileColumns) < settings.toughRows ? 2 : 1);
  const tiles = [];
  const particles = [];
  const paddle = { x: width / 2, target: width / 2, y: height - 30, width: settings.paddleWidth };
  const ball = { x: 0, y: 0, vx: 0, vy: 0, stuck: true };
  const held = heldKeys(signal);
  let lives = settings.lives;
  let broken = 0;
  let elapsed = 0;
  let cursor;

  const speed = () => settings.ballSpeed * (1 + .3 * broken / tileCount);
  const percent = () => Math.floor(100 * broken / tileCount);
  function update() { stats(`${percent()}%`, `${settings.targetPercent}%`, lives); }

  function launch() {
    if (!ball.stuck || !isRunning()) return;
    const angle = (Math.random() - .5) * .7;
    ball.stuck = false;
    ball.vx = Math.sin(angle) * speed();
    ball.vy = -Math.cos(angle) * speed();
    sfx('turn');
  }

  async function reveal(index) {
    for (let attempt = 0; attempt < 3 && !signal.aborted; attempt++) {
      try {
        const url = await openPart(index);
        if (!url) return;
        const tile = new Image();
        tile.src = url;
        tiles[index] = { image: tile, since: elapsed };
        return;
      } catch {
        await new Promise(resolve => setTimeout(resolve, 700));
      }
    }
  }

  function strike(index) {
    const x = (index % tileColumns + .5) * cellWidth;
    const y = (Math.floor(index / tileColumns) + .5) * cellHeight;
    if (--bricks[index]) { sfx('hit'); return; }
    broken++;
    for (let i = 0; i < 10; i++) {
      const angle = Math.random() * Math.PI * 2;
      const pace = 40 + Math.random() * 110;
      particles.push({ x, y, vx: Math.cos(angle) * pace, vy: Math.sin(angle) * pace, ttl: .35 + Math.random() * .25 });
    }
    sfx('reveal');
    void reveal(index);
    update();
    if (broken >= goal) finish(true, `ブロックの ${percent()}% を壊し、絵を完成させました。`);
  }

  function advance(dt) {
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    if (ball.x < radius) { ball.x = radius; ball.vx = Math.abs(ball.vx); }
    if (ball.x > width - radius) { ball.x = width - radius; ball.vx = -Math.abs(ball.vx); }
    if (ball.y < radius) { ball.y = radius; ball.vy = Math.abs(ball.vy); }
    const reach = paddle.width / 2 + radius;
    if (ball.vy > 0 && ball.y + radius >= paddle.y && ball.y - radius <= paddle.y + 12 && Math.abs(ball.x - paddle.x) <= reach) {
      // Where the ball lands on the bar sets its angle, up to 60 degrees from straight up.
      const angle = limit((ball.x - paddle.x) / reach, -1, 1) * 1.05;
      ball.vx = Math.sin(angle) * speed();
      ball.vy = -Math.cos(angle) * speed();
      ball.y = paddle.y - radius;
      sfx('bounce');
      return;
    }
    if (ball.y - radius > height) {
      lives--;
      ball.stuck = true;
      sfx('hurt');
      update();
      if (!lives) finish(false, `ブロックの ${percent()}% を壊しました。`);
      return;
    }
    if (ball.y - radius >= picture) return;
    const columns = [Math.floor((ball.x - radius) / cellWidth), Math.floor((ball.x + radius) / cellWidth)];
    const rows = [Math.floor((ball.y - radius) / cellHeight), Math.floor((ball.y + radius) / cellHeight)];
    for (let row = Math.max(0, rows[0]); row <= Math.min(tileRows - 1, rows[1]); row++) {
      for (let column = Math.max(0, columns[0]); column <= Math.min(tileColumns - 1, columns[1]); column++) {
        const index = row * tileColumns + column;
        if (!bricks[index]) continue;
        const result = bounce(ball, column * cellWidth, row * cellHeight, (column + 1) * cellWidth, (row + 1) * cellHeight);
        if (!result) continue;
        ball.vx = result.vx;
        ball.vy = result.vy;
        strike(index);
        return;
      }
    }
  }

  function step(dt) {
    elapsed += dt;
    const steer = (held.has('ArrowRight') ? 1 : 0) - (held.has('ArrowLeft') ? 1 : 0);
    if (steer) paddle.target = paddle.x + steer * 80;
    if (held.has(' ')) launch();
    const edge = paddle.width / 2;
    paddle.target = limit(paddle.target, edge, width - edge);
    paddle.x += limit(paddle.target - paddle.x, -1100 * dt, 1100 * dt);
    for (let i = particles.length - 1; i >= 0; i--) {
      const part = particles[i];
      part.x += part.vx * dt;
      part.y += part.vy * dt;
      part.vy += 260 * dt;
      part.ttl -= dt;
      if (part.ttl <= 0) particles.splice(i, 1);
    }
    if (ball.stuck) {
      ball.x = paddle.x;
      ball.y = paddle.y - radius;
      return;
    }
    // Short sub-steps keep a fast ball from passing through a block or the bar.
    const pieces = Math.ceil(speed() * dt / 3);
    for (let i = 0; i < pieces && !ball.stuck && !signal.aborted; i++) advance(dt / pieces);
  }

  function draw() {
    ctx.fillStyle = palette.field;
    ctx.fillRect(0, 0, width, height);
    if (base.complete && base.naturalWidth) ctx.drawImage(base, 0, 0, width, picture);
    const scale = width / config.width;
    tiles.forEach((tile, index) => {
      if (!tile.image.complete || !tile.image.naturalWidth) return;
      const { left, top, width: w, height: h } = config.regions[index];
      ctx.drawImage(tile.image, left * scale, top * scale, w * scale, h * scale);
      const fresh = 1 - (elapsed - tile.since) / .4;
      if (fresh <= 0) return;
      ctx.fillStyle = palette['field-text'];
      ctx.globalAlpha = fresh * .8;
      ctx.fillRect(left * scale, top * scale, w * scale, h * scale);
      ctx.globalAlpha = 1;
    });
    bricks.forEach((hp, index) => {
      if (!hp) return;
      const row = Math.floor(index / tileColumns);
      const x = index % tileColumns * cellWidth + 1.5;
      const y = row * cellHeight + 1.5;
      const w = cellWidth - 3;
      const h = cellHeight - 3;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 6);
      // Smoked glass: the base image stays readable underneath, and a cleared tile looks bright beside it.
      const tint = palette.pieces[row % palette.pieces.length];
      ctx.fillStyle = palette.field;
      ctx.globalAlpha = .55;
      ctx.fill();
      ctx.fillStyle = tint;
      ctx.globalAlpha = .14;
      ctx.fill();
      ctx.globalAlpha = .75;
      ctx.lineWidth = 1;
      ctx.strokeStyle = tint;
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.globalAlpha = .38;
      ctx.fillRect(x + 7, y + 3.5, w - 14, 1.2);
      if (hp > 1) {
        // Blocks that need two hits carry corner brackets as well as a brighter edge.
        ctx.globalAlpha = .9;
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = palette['field-text'];
        ctx.beginPath();
        for (const [cx, cy, sx, sy] of [[x + 6, y + 8, 1, 1], [x + w - 6, y + 8, -1, 1], [x + 6, y + h - 6, 1, -1], [x + w - 6, y + h - 6, -1, -1]]) {
          ctx.moveTo(cx + sx * 8, cy);
          ctx.lineTo(cx, cy);
          ctx.lineTo(cx, cy + sy * 8);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    });
    ctx.strokeStyle = palette.grid;
    ctx.globalAlpha = .5;
    ctx.setLineDash([3, 5]);
    ctx.beginPath();
    ctx.moveTo(0, picture + .5);
    ctx.lineTo(width, picture + .5);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    ctx.fillStyle = palette['field-text'];
    for (const { x, y, ttl } of particles) {
      ctx.globalAlpha = Math.min(1, ttl * 3);
      ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
    }
    ctx.globalAlpha = 1;
    ctx.shadowColor = palette.signal;
    ctx.shadowBlur = 12;
    ctx.fillStyle = palette.signal;
    ctx.beginPath();
    ctx.roundRect(paddle.x - paddle.width / 2, paddle.y, paddle.width, 11, 5.5);
    ctx.fill();
    ctx.fillStyle = palette['field-text'];
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    if (ball.stuck) {
      ctx.font = '700 11px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.globalAlpha = .6 + .4 * Math.sin(elapsed * 5);
      ctx.fillText('TAP TO LAUNCH', width / 2, paddle.y - 26);
      ctx.globalAlpha = 1;
    }
  }

  const follow = event => {
    if (!isRunning() || cursor !== event.pointerId) return;
    const bounds = canvas.getBoundingClientRect();
    paddle.target = (event.clientX - bounds.left) / bounds.width * width;
  };
  canvas.addEventListener('pointerdown', event => {
    if (!isRunning() || event.button !== 0 || cursor !== undefined) return;
    cursor = event.pointerId;
    canvas.setPointerCapture(cursor);
    follow(event);
  }, { signal });
  canvas.addEventListener('pointermove', follow, { signal });
  canvas.addEventListener('pointerup', event => { if (cursor === event.pointerId) launch(); }, { signal });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(type, event => {
    if (cursor === event.pointerId) cursor = undefined;
  }, { signal });
  const release = () => { cursor = undefined; paddle.target = paddle.x; };
  document.addEventListener('visibilitychange', release, { signal });
  update();
  const pause = loop(step, draw, signal);
  return value => { release(); pause(value); };
}
