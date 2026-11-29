import { tileColumns, tileCount, tileRows } from './catalog.js';
import { sfx } from './sound.js';
import { boardCard, el, heldKeys, loop, statRow } from './ui.js';

const width = 360;
const margin = 132;
const radius = 6;
const refillDelay = 3;
const specialMarks = { burst: '✦', split: 'Ⅱ', wide: '↔' };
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

export function mount({ config, area, status, signal, palette, isRunning, baseUrl, openPart, finish, level = 0 }) {
  const { settings } = config;
  const picture = Math.round(width * config.height / config.width);
  const height = picture + margin;
  const paddleOnTop = settings.paddleSide === 'top';
  const pictureTop = paddleOnTop ? margin : 0;
  // Play uses one coordinate system. Only the board and its moving objects are reflected when drawn.
  const viewY = (y, size = 0) => paddleOnTop ? height - y - size : y;
  const labelY = (baseline, ascent) => viewY(baseline) + (paddleOnTop ? ascent : 0);
  const density = 2;
  const { card, canvas, ctx } = boardCard('breaker-board', width * density, height * density, 'イラストブロック崩しの盤面', 'BRICK FIELD', 'なぞって移動');
  ctx.scale(density, density);
  const controls = el('div', 'play-controls');
  const notice = el('p', 'hint play-notice');
  notice.setAttribute('role', 'status');
  controls.append(el('p', 'hint', paddleOnTop ? '盤面をなぞって上のバーを動かし、指を離すとボールを下へ発射'
    : '盤面をなぞってバーを動かし、指を離すとボールを発射'), notice);
  area.append(card, controls);
  const stats = statRow(status, ['破壊率', '目標', '残り回数']);
  const base = new Image();
  base.src = baseUrl;
  const cellWidth = width / tileColumns;
  const cellHeight = picture / tileRows;
  const goal = breakGoal(settings.targetPercent);
  const bricks = Array.from({ length: tileCount }, (_, index) => Math.floor(index / tileColumns) < settings.toughRows ? 2 : 1);
  const specials = new Map([[37 + level % 3, 'burst'], [29 + level % 4, 'split'], [42 + level % 4, 'wide']]);
  if (level > 0) specials.set(19 + level % 3, 'burst');
  const highlights = new Set(settings.highlightTiles);
  const tiles = [];
  const particles = [];
  const paddle = { x: width / 2, target: width / 2, y: height - 30, width: settings.paddleWidth };
  const restingBall = () => ({ x: paddle.x, y: paddle.y - radius, vx: 0, vy: 0, stuck: true, strong: false });
  const balls = Array.from({ length: settings.twoBalls ? 2 : 1 }, restingBall);
  const refills = [];
  const held = heldKeys(signal);
  let lives = settings.lives;
  let broken = 0;
  let elapsed = 0;
  let cursor;
  let wideUntil = 0;
  let rescueUntil = 0;
  let rescueUsed = false;
  let fever = false;
  let ended = false;
  let noticeEnd = 0;
  let streak = 0;
  let combo = 0;
  let lastBreak = -5;

  const speed = () => settings.ballSpeed * (1 + .3 * broken / tileCount) * (elapsed < rescueUntil ? .78 : 1);
  const percent = () => Math.floor(100 * broken / tileCount);
  function update() { stats(`${percent()}%`, `${settings.targetPercent}%`, lives); }

  function announce(message) {
    notice.textContent = message;
    noticeEnd = elapsed + 2.4;
  }

  function conclude(won) {
    if (ended) return;
    ended = true;
    finish(won, won ? `ブロックの ${percent()}% を壊し、絵を完成させました。` : `ブロックの ${percent()}% を壊しました。`,
      { progress: percent(), misses: settings.lives - lives, combo });
  }

  function fireBall(ball, angle) {
    const pace = speed();
    ball.stuck = false;
    ball.vx = Math.sin(angle) * pace;
    ball.vy = -Math.cos(angle) * pace;
  }

  function launch() {
    const resting = balls.filter(ball => ball.stuck);
    if (!resting.length || !isRunning() || ended) return;
    if (rescueUntil === Infinity) rescueUntil = elapsed + 3;
    const center = (Math.random() - .5) * .55;
    resting.forEach((ball, index) => {
      const angle = center + (index - (resting.length - 1) / 2) * .6;
      fireBall(ball, angle);
    });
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

  function strike(index, ball, strong = false) {
    if (!bricks[index]) return;
    const column = index % tileColumns;
    const row = Math.floor(index / tileColumns);
    const x = (column + .5) * cellWidth;
    const y = (row + .5) * cellHeight;
    bricks[index] = Math.max(0, bricks[index] - (strong ? 2 : 1));
    if (bricks[index]) { sfx('hit'); return; }
    broken++;
    for (let i = 0; i < 10; i++) {
      const angle = Math.random() * Math.PI * 2;
      const pace = 40 + Math.random() * 110;
      particles.push({ x, y, vx: Math.cos(angle) * pace, vy: Math.sin(angle) * pace, ttl: .35 + Math.random() * .25 });
    }
    streak = elapsed - lastBreak <= 3 ? streak + 1 : 1;
    lastBreak = elapsed;
    combo = Math.max(combo, streak);
    sfx('reveal', streak);
    // Reward tiles are numbered from the top of the illustration in either layout.
    const tile = (paddleOnTop ? tileRows - 1 - row : row) * tileColumns + column;
    if (!highlights.has(tile)) void reveal(tile);
    const kind = specials.get(index);
    if (kind === 'split' && balls.length + refills.length < 3) {
      const vx = ball.vx > 0 ? -Math.max(78, ball.vx) : Math.max(78, -ball.vx);
      balls.push({ ...ball, vx, vy: Math.max(90, Math.abs(ball.vy)), strong: false });
      announce('ボールが分裂');
    } else if (kind === 'wide') {
      wideUntil = elapsed + 8;
      announce('バーが拡大');
    } else if (kind === 'burst') {
      const neighbors = [index - tileColumns, index + tileColumns, ...(column ? [index - 1] : []), ...(column < tileColumns - 1 ? [index + 1] : [])];
      announce('爆弾・周囲のブロックを破壊');
      for (const neighbor of neighbors) strike(neighbor, ball, true);
    }
  }

  function advance(ball, dt) {
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    if (ball.x < radius) { ball.x = radius; ball.vx = Math.abs(ball.vx); }
    if (ball.x > width - radius) { ball.x = width - radius; ball.vx = -Math.abs(ball.vx); }
    if (ball.y < radius) { ball.y = radius; ball.vy = Math.abs(ball.vy); }
    const reach = paddle.width / 2 + radius;
    if (ball.vy > 0 && ball.y + radius >= paddle.y && ball.y - radius <= paddle.y + 12 && Math.abs(ball.x - paddle.x) <= reach) {
      // Where the ball lands on the bar sets its angle, up to 60 degrees from straight up.
      const relative = limit((ball.x - paddle.x) / reach, -1, 1);
      const angle = relative * 1.05;
      ball.strong = Math.abs(relative) >= .68;
      const pace = speed() * (ball.strong ? 1.22 : 1);
      ball.vx = Math.sin(angle) * pace;
      ball.vy = -Math.cos(angle) * pace;
      ball.y = paddle.y - radius;
      sfx('bounce', ball.strong ? 4 : 1);
      return;
    }
    if (ball.y - radius > height) {
      balls.splice(balls.indexOf(ball), 1);
      if (balls.length) {
        refills.push(elapsed + refillDelay);
        return;
      }
      refills.length = 0;
      lives--;
      streak = 0;
      sfx('hurt');
      update();
      if (!lives) { conclude(false); return; }
      if (lives === 1 && !rescueUsed) {
        rescueUsed = true;
        rescueUntil = Infinity;
        announce('緊急援護・次の発射から3秒ゆっくり');
      }
      balls.push(restingBall());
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
        if (!fever) {
          if (ball.vx !== result.vx) ball.x = result.vx < 0 ? column * cellWidth - radius : (column + 1) * cellWidth + radius;
          else ball.y = result.vy < 0 ? row * cellHeight - radius : (row + 1) * cellHeight + radius;
          Object.assign(ball, result);
        }
        strike(index, ball, fever || ball.strong);
        ball.strong = false;
        if (broken >= goal) conclude(true);
        else if (!fever && broken >= Math.ceil(goal * .8)) {
          fever = true;
          announce('フィーバー・ボールが貫通');
          sfx('good');
        }
        update();
        return;
      }
    }
  }

  function step(dt) {
    if (ended) return;
    elapsed += dt;
    if (elapsed >= rescueUntil && elapsed - dt < rescueUntil) {
      for (const ball of balls) { ball.vx /= .78; ball.vy /= .78; }
    }
    if (notice.textContent && elapsed >= noticeEnd) notice.textContent = '';
    const steer = (held.has('ArrowRight') ? 1 : 0) - (held.has('ArrowLeft') ? 1 : 0);
    if (steer) paddle.target = paddle.x + steer * 80;
    if (held.has(' ')) launch();
    paddle.width = Math.min(196, settings.paddleWidth + (elapsed < wideUntil || elapsed < rescueUntil ? 32 : 0));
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
    // Short sub-steps keep a fast ball from passing through a block or the bar.
    for (const [index, ball] of [...balls].entries()) {
      if (ball.stuck) {
        ball.x = paddle.x + (index - (balls.length - 1) / 2) * 17;
        ball.y = paddle.y - radius;
        continue;
      }
      const pieces = Math.ceil(Math.hypot(ball.vx, ball.vy) * dt / 3);
      for (let i = 0; i < pieces && !ended && balls.includes(ball); i++) advance(ball, dt / pieces);
    }
    while (!ended && refills[0] <= elapsed) {
      refills.shift();
      const ball = restingBall();
      fireBall(ball, (Math.random() - .5) * .55);
      balls.push(ball);
      sfx('turn');
    }
  }

  function draw() {
    ctx.fillStyle = palette.field;
    ctx.fillRect(0, 0, width, height);
    if (base.complete && base.naturalWidth) ctx.drawImage(base, 0, pictureTop, width, picture);
    const scaleX = width / config.width;
    const scaleY = picture / config.height;
    tiles.forEach((tile, index) => {
      if (!tile.image.complete || !tile.image.naturalWidth) return;
      const { left, top, width: w, height: h } = config.regions[index];
      const x = left * scaleX;
      const y = pictureTop + top * scaleY;
      ctx.drawImage(tile.image, x, y, w * scaleX, h * scaleY);
      const fresh = 1 - (elapsed - tile.since) / .4;
      if (fresh <= 0) return;
      ctx.fillStyle = palette['field-text'];
      ctx.globalAlpha = fresh * .8;
      ctx.fillRect(x, y, w * scaleX, h * scaleY);
      ctx.globalAlpha = 1;
    });
    bricks.forEach((hp, index) => {
      if (!hp) return;
      const row = Math.floor(index / tileColumns);
      const x = index % tileColumns * cellWidth + 1.5;
      const w = cellWidth - 3;
      const h = cellHeight - 3;
      const y = viewY(row * cellHeight + 1.5, h);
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
      const special = specials.get(index);
      if (special) {
        ctx.textAlign = 'center';
        ctx.font = '800 17px system-ui';
        ctx.fillStyle = palette['field-text'];
        ctx.fillText(specialMarks[special], x + w / 2, y + h / 2 + 6);
      }
    });
    ctx.strokeStyle = palette.grid;
    ctx.globalAlpha = .5;
    ctx.setLineDash([3, 5]);
    ctx.beginPath();
    ctx.moveTo(0, viewY(picture + .5));
    ctx.lineTo(width, viewY(picture + .5));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    ctx.fillStyle = palette['field-text'];
    for (const { x, y, ttl } of particles) {
      ctx.globalAlpha = Math.min(1, ttl * 3);
      ctx.fillRect(x - 1.5, viewY(y - 1.5, 3), 3, 3);
    }
    ctx.globalAlpha = 1;
    ctx.shadowColor = palette.signal;
    ctx.shadowBlur = 12;
    ctx.fillStyle = palette.signal;
    ctx.beginPath();
    ctx.roundRect(paddle.x - paddle.width / 2, viewY(paddle.y, 11), paddle.width, 11, 5.5);
    ctx.fill();
    for (const ball of balls) {
      ctx.fillStyle = fever || ball.strong ? palette.signal : palette['field-text'];
      ctx.beginPath();
      ctx.arc(ball.x, viewY(ball.y), radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.shadowBlur = 0;
    if (balls.some(ball => ball.stuck)) {
      ctx.font = '700 11px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.globalAlpha = .6 + .4 * Math.sin(elapsed * 5);
      ctx.fillText('TAP TO LAUNCH', width / 2, labelY(paddle.y - 26, 8));
      ctx.globalAlpha = 1;
    } else if (refills.length) {
      ctx.font = '700 12px system-ui';
      ctx.textAlign = 'center';
      ctx.fillStyle = palette['field-text'];
      ctx.fillText(`ボール補充まで ${Math.ceil(refills[0] - elapsed)} 秒`, width / 2, labelY(paddle.y + 24, 9));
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
