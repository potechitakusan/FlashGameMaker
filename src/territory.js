import { aimBeam, beamTouches, boardDimensions, closeTrail, launchBarrier, makeBoard } from './territory-model.js';
import { sfx } from './sound.js';
import { boardCard, button, connectTouch, el, loop, repeatPress, statRow } from './ui.js';

const swipeThreshold = 12;
const moveRepeat = 90;
const chargeTime = 2;
const beamTravel = .16;
const beamEnd = chargeTime + beamTravel + 3;
const beamReach = age => Math.min(1, (age - chargeTime) / beamTravel);

export function mount({ config, area, status, signal, palette, isRunning, baseUrl, assetUrl, openPart, finish, level = 0 }) {
  const { settings, width, height, enemyPack, regions = [] } = config;
  const { columns, rows } = boardDimensions(width, height);
  const board = makeBoard(columns, rows, settings.mask);
  const { claimed, targetCells } = board;
  const canvasWidth = Math.min(540, width);
  const canvasHeight = Math.round(canvasWidth * height / width);
  const { card, canvas, ctx } = boardCard('territory-board', canvasWidth, canvasHeight, 'イラスト陣取りの盤面', 'CAPTURE FIELD', 'スワイプで方向入力');
  const stats = statRow(status, ['キャラ確保率', '目標', '残り回数', 'バリアー']);
  const controls = el('div', 'play-controls');
  const notice = el('p', 'hint play-notice');
  notice.setAttribute('role', 'status');
  const failedTiles = new Set();
  const retry = button('secondary', '報酬画像を読み直す', () => [...failedTiles].forEach(loadTile));
  retry.hidden = true;
  area.append(card, controls);
  const image = new Image();
  image.src = baseUrl;
  const unitX = canvas.width / columns;
  const unitY = canvas.height / rows;
  const unit = Math.min(unitX, unitY);
  const rewardLayer = el('canvas');
  rewardLayer.width = canvas.width;
  rewardLayer.height = canvas.height;
  const rewardCtx = rewardLayer.getContext('2d');
  const tileInfo = regions.map(({ left, top, width: tileWidth, height: tileHeight }, index) => {
    const right = left + tileWidth;
    const bottom = top + tileHeight;
    const scaleX = canvas.width / width;
    const scaleY = canvas.height / height;
    const x = Math.round(left * scaleX);
    const y = Math.round(top * scaleY);
    return {
      index, x, y, w: Math.round(right * scaleX) - x, h: Math.round(bottom * scaleY) - y,
      firstColumn: Math.max(1, Math.floor(left * columns / width)), lastColumn: Math.min(columns - 1, Math.ceil(right * columns / width)),
      firstRow: Math.max(1, Math.floor(top * rows / height)), lastRow: Math.min(rows - 1, Math.ceil(bottom * rows / height)),
    };
  });
  let rewardMask;
  let rewardDirty = false;
  const origin = { x: Math.floor(columns / 2), y: rows - 1 };
  let x = origin.x;
  let y = origin.y;
  let anchor = origin;
  let lives = settings.lives;
  let captured = 0;
  let swipe = null;
  let frozen = 0;
  let streak = 0;
  let combo = 0;
  let rescueUsed = false;
  let beam;
  let nextBeam = 5;
  let shielded = false;
  let guardedFor = 0;
  const barriers = [];
  const trail = new Set();
  const corners = [[1.5, 1.5], [columns - 1.5, 1.5], [columns - 1.5, rows - 1.5], [1.5, rows - 1.5]];
  const sprites = new Map();
  const hazards = Array.from({ length: settings.hazards }, (_, index) => {
    const kind = (index + level) % 3;
    const shoots = index === settings.hazards - 1;
    const role = shoots ? 'boss' : ['scout', 'heavy', 'mid'][kind];
    if (!sprites.has(role)) {
      const sprite = new Image();
      sprite.src = assetUrl(`./enemies/${enemyPack}/${role}.webp`);
      sprites.set(role, sprite);
    }
    return { kind, shoots, sprite: sprites.get(role), corner: 1,
      x: kind === 1 ? 1.5 : columns * (.30 + .4 * (index + 1) / (settings.hazards + 1)), y: kind === 1 ? 1.5 : rows * (.32 + (index % 2) * .28),
      dx: settings.hazardSpeed * (index % 2 ? -1 : 1), dy: settings.hazardSpeed * (.42 + index * .13),
    };
  });
  const percentage = () => Math.floor(100 * captured / targetCells);
  const conclude = won => finish(won, `キャラクターの ${percentage()}% を確保しました。`, { progress: percentage(), misses: settings.lives - lives, combo });

  function freeze(seconds, message) {
    frozen = Math.max(frozen, seconds);
    notice.textContent = message;
  }

  function update() { stats(`${percentage()}%`, `${settings.targetPercent}%`, lives, shielded ? 'あり' : '—'); }

  async function loadTile(tile) {
    tile.loading = true;
    failedTiles.delete(tile);
    retry.hidden = !failedTiles.size;
    try {
      const url = await openPart(tile.index);
      if (signal.aborted || !url) return;
      const piece = new Image();
      piece.src = url;
      await piece.decode();
      if (signal.aborted) return;
      tile.image = piece;
      rewardDirty = true;
    } catch {
      if (signal.aborted) return;
      failedTiles.add(tile);
      retry.hidden = false;
    } finally {
      tile.loading = false;
    }
  }

  function tileTouchesClaim(tile) {
    for (let row = tile.firstRow; row < tile.lastRow; row++) {
      for (let column = tile.firstColumn; column < tile.lastColumn; column++) {
        if (claimed[row * columns + column]) return true;
      }
    }
    return false;
  }

  function revealClaim() {
    if (!tileInfo.length) return;
    rewardMask = new Path2D();
    // The border is playable from the start. The reward only covers captured interior cells.
    for (let row = 1; row < rows - 1; row++) {
      const top = Math.round(row * unitY);
      const bottom = Math.round((row + 1) * unitY);
      for (let column = 1; column < columns - 1; column++) {
        if (!claimed[row * columns + column]) continue;
        const left = Math.round(column * unitX);
        const right = Math.round((column + 1) * unitX);
        rewardMask.rect(left, top, right - left, bottom - top);
      }
    }
    rewardDirty = true;
    for (const tile of tileInfo) {
      if (!tile.image && !tile.loading && tileTouchesClaim(tile)) void loadTile(tile);
    }
  }

  function move(dx, dy) {
    const tx = x + dx;
    const ty = y + dy;
    if (tx < 0 || ty < 0 || tx >= columns || ty >= rows) return;
    const index = ty * columns + tx;
    if (trail.has(index)) return;
    x = tx;
    y = ty;
    if (claimed[index]) {
      if (trail.size) {
        const before = captured;
        captured = closeTrail(board, trail, hazards);
        trail.clear();
        update();
        combo = Math.max(combo, ++streak);
        sfx('reveal', streak);
        if (100 * captured >= settings.targetPercent * targetCells) conclude(true);
        else {
          revealClaim();
          if ((captured - before) / targetCells >= .1) freeze(settings.captureFreeze ?? 2, '大きく確保・妨害物が一時停止');
        }
      }
      anchor = { x, y };
      return;
    }
    trail.add(index);
  }

  const moves = Object.fromEntries([
    ['←', '左', -1, 0, 'ArrowLeft'], ['↑', '上', 0, -1, 'ArrowUp'], ['↓', '下', 0, 1, 'ArrowDown'], ['→', '右', 1, 0, 'ArrowRight'],
  ].map(([icon, label, dx, dy, key]) => [key, { icon, label, act: () => move(dx, dy), repeat: moveRepeat, keys: [key] }]));
  connectTouch(controls, Object.values(moves), isRunning, signal);
  controls.append(el('p', 'hint', '矢印かスワイプで移動。線をつなぐと確保した場所が報酬画像に変わります。ビームの予告線を避け、飛んでくるバリアーを拾えます。'), notice, retry);
  update();

  const swipeInput = repeatPress(() => swipe?.action?.(), moveRepeat, isRunning, signal);
  function releaseSwipe() {
    swipe = null;
    swipeInput.release();
  }

  // Lock to the initial direction and hold that arrow until the player releases the gesture.
  canvas.addEventListener('pointerdown', event => {
    if (swipe || !isRunning() || event.button !== 0) return;
    canvas.setPointerCapture(event.pointerId);
    swipe = { id: event.pointerId, x: event.clientX, y: event.clientY };
  }, { signal });
  canvas.addEventListener('pointermove', event => {
    if (!swipe || swipe.action || event.pointerId !== swipe.id || !isRunning()) return;
    const dx = event.clientX - swipe.x;
    const dy = event.clientY - swipe.y;
    const horizontal = Math.abs(dx) >= Math.abs(dy);
    if (Math.abs(horizontal ? dx : dy) < swipeThreshold) return;
    const direction = horizontal ? (dx > 0 ? 'ArrowRight' : 'ArrowLeft') : (dy > 0 ? 'ArrowDown' : 'ArrowUp');
    swipe.action = moves[direction].act;
    swipeInput.press();
  }, { signal });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, event => { if (event.pointerId === swipe?.id) releaseSwipe(); }, { signal });
  }
  document.addEventListener('visibilitychange', releaseSwipe, { signal });

  function blocked(tx, ty) { return tx < 0 || tx >= columns || ty < 0 || ty >= rows || claimed[Math.floor(ty) * columns + Math.floor(tx)]; }

  function hit() {
    if (guardedFor > 0) return;
    if (shielded) {
      shielded = false;
      guardedFor = .65;
      sfx('bounce');
    } else {
      trail.clear();
      ({ x, y } = anchor);
      lives--;
      streak = 0;
      sfx('hurt');
      if (!lives) conclude(false);
      else if (lives === 1 && !rescueUsed) {
        rescueUsed = true;
        freeze(2.5, '緊急停止');
      }
    }
    update();
  }

  function stepBeam(delta) {
    const player = { x: x + .5, y: y + .5 };
    if (!beam) {
      nextBeam -= delta;
      if (nextBeam <= 0) {
        beam = { ...aimBeam(hazards.at(-1), player, columns, rows), age: 0, hit: false };
        sfx('alert');
      }
      return;
    }
    beam.age += delta;
    if (beam.age >= beamEnd) {
      barriers.push(launchBarrier(beam, player));
      beam = undefined;
      nextBeam = 5;
      return;
    }
    if (beam.age - delta < chargeTime && beam.age >= chargeTime) sfx('hit');
    if (beam.age < chargeTime || beam.hit || guardedFor > 0) return;
    const reach = beamReach(beam.age);
    const onBeam = (px, py) => beamTouches(beam, px, py, reach);
    if (onBeam(player.x, player.y) || [...trail].some(index => onBeam(index % columns + .5, Math.floor(index / columns) + .5))) {
      beam.hit = true;
      hit();
    }
  }

  function stepBarriers(delta) {
    for (let i = barriers.length - 1; i >= 0; i--) {
      const item = barriers[i];
      item.x += item.dx * delta;
      item.y += item.dy * delta;
      if (item.x < 0 || item.x > columns || item.y < 0 || item.y > rows) barriers.splice(i, 1);
      else if (Math.hypot(item.x - x - .5, item.y - y - .5) < .75) {
        barriers.splice(i, 1);
        shielded = true;
        sfx('good');
        update();
      }
    }
  }

  function step(delta) {
    guardedFor -= delta;
    stepBarriers(delta);
    if (frozen > 0) {
      frozen -= delta;
      if (frozen <= 0) notice.textContent = '';
      if (beam) stepBeam(delta);
      return;
    }
    stepBeam(delta);
    if (!lives || frozen > 0) return;
    for (const enemy of hazards) {
      if (enemy.shoots && beam) continue;
      if (enemy.kind === 1 || (enemy.kind === 2 && trail.size)) {
        const target = enemy.kind === 1 ? corners[enemy.corner] : [x + .5, y + .5];
        const distance = Math.hypot(target[0] - enemy.x, target[1] - enemy.y);
        if (enemy.kind === 1 && (distance < .4 || blocked(target[0], target[1]))) enemy.corner = (enemy.corner + 1) % corners.length;
        else if (distance > .1) {
          enemy.dx = (target[0] - enemy.x) / distance * settings.hazardSpeed;
          enemy.dy = (target[1] - enemy.y) / distance * settings.hazardSpeed;
        }
      }
      const tx = enemy.x + enemy.dx * delta;
      const ty = enemy.y + enemy.dy * delta;
      if (blocked(tx, enemy.y)) enemy.dx *= -1;
      else enemy.x = tx;
      if (blocked(enemy.x, ty)) enemy.dy *= -1;
      else enemy.y = ty;
      if (!trail.has(Math.floor(enemy.y) * columns + Math.floor(enemy.x))) continue;
      hit();
      break;
    }
  }

  function drawBeam() {
    const charging = beam.age < chargeTime;
    const reach = charging ? 1 : beamReach(beam.age);
    const startX = beam.x * unitX;
    const startY = beam.y * unitY;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(startX + (beam.endX * unitX - startX) * reach, startY + (beam.endY * unitY - startY) * reach);
    if (charging) {
      ctx.strokeStyle = '#ffe08b';
      ctx.lineWidth = Math.max(3, unit * .24);
      ctx.setLineDash([unit * .65, unit * .45]);
      ctx.lineDashOffset = -beam.age * unit * 3;
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#ff4c81';
      ctx.lineWidth = (beam.horizontal ? unitY : unitX) * 1.1;
      ctx.shadowColor = '#ff4c81';
      ctx.shadowBlur = unit * .9;
      ctx.stroke();
      ctx.strokeStyle = '#fff4fa';
      ctx.lineWidth *= .35;
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawShield(cx, cy) {
    const size = unit * .7;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.beginPath();
    ctx.moveTo(0, -size);
    ctx.lineTo(size * .86, -size * .54);
    ctx.lineTo(size * .65, size * .42);
    ctx.lineTo(0, size);
    ctx.lineTo(-size * .65, size * .42);
    ctx.lineTo(-size * .86, -size * .54);
    ctx.closePath();
    ctx.fillStyle = '#08767a';
    ctx.fill();
    ctx.lineWidth = Math.max(2, unit * .14);
    ctx.strokeStyle = '#b9fff5';
    ctx.shadowColor = '#72ffeb';
    ctx.shadowBlur = unit * .55;
    ctx.stroke();
    ctx.restore();
  }

  function draw() {
    ctx.fillStyle = palette.field;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (image.complete && image.naturalWidth) ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    if (rewardDirty) {
      rewardCtx.clearRect(0, 0, canvas.width, canvas.height);
      rewardCtx.save();
      rewardCtx.clip(rewardMask);
      rewardCtx.fillStyle = palette.field;
      for (const { image, x, y, w, h } of tileInfo) {
        if (!image) continue;
        rewardCtx.fillRect(x, y, w, h);
        rewardCtx.drawImage(image, x, y, w, h);
      }
      rewardCtx.restore();
      rewardDirty = false;
    }
    if (rewardMask) ctx.drawImage(rewardLayer, 0, 0);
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
    if (beam) drawBeam();
    for (const item of barriers) drawShield(item.x * unitX, item.y * unitY);
    for (const enemy of hazards) {
      const px = enemy.x * unitX;
      const py = enemy.y * unitY;
      const size = unit * (enemy.shoots ? 4.4 : 3.3);
      ctx.save();
      ctx.shadowBlur = unit * .8;
      ctx.shadowColor = enemy.shoots ? '#ff4c81' : '#090c1d';
      if (enemy.sprite.complete && enemy.sprite.naturalWidth) ctx.drawImage(enemy.sprite, px - size / 2, py - size / 2, size, size);
      if (enemy.shoots && beam && beam.age < chargeTime) {
        const labelX = Math.max(unit * 1.7, Math.min(canvas.width - unit * 1.7, px));
        const labelY = Math.max(unit * .6, py - size * .55);
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#231523';
        ctx.fillRect(labelX - unit * 1.18, labelY - unit * .56, unit * 2.36, unit * 1.12);
        ctx.font = `800 ${Math.max(13, unit * .84)}px system-ui`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#ffe08b';
        ctx.fillText(`${beam.arrow} ${Math.ceil(chargeTime - beam.age)}`, labelX, labelY);
      }
      ctx.restore();
    }
    if (shielded || guardedFor > 0) drawShield((x + .5) * unitX, (y + .5) * unitY);
    ctx.beginPath();
    ctx.arc((x + .5) * unitX, (y + .5) * unitY, Math.max(4, unitX * .42), 0, Math.PI * 2);
    ctx.fillStyle = palette.signal;
    ctx.strokeStyle = palette.field;
    ctx.fill();
    ctx.stroke();
  }

  const pause = loop(step, draw, signal);
  return value => { releaseSwipe(); pause(value); };
}
