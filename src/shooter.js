import { enemyPacks, tileCount } from './catalog.js';
import { sfx } from './sound.js';
import { boardCard, connectTouch, el, heldKeys, loop, statRow } from './ui.js';
import { bossPattern, fieldWidth as width, formations, makeEnemy, placeEnemy, roles, shieldClosed } from './shooter-patterns.js';

const height = 372;
const phases = ['wave', 'mid', 'wave', 'mid', 'wave', 'boss'];
const phaseNames = ['編隊 1', '中ボス 1', '編隊 2', '中ボス 2', '編隊 3', '大ボス'];
const powerNames = { spread: '3方向', pierce: '貫通', shield: 'シールド' };
const powerSymbols = { spread: 'Ⅲ', pierce: '⇡', shield: '○' };
const limit = (value, min, max) => Math.max(min, Math.min(max, value));
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export function tileCap(phase) { return phases[phase] === 'boss' ? tileCount - 1 : tileCount / 2; }

export function mount({ config, area, status, signal, palette, isRunning, makeGallery, finish, assetUrl, level = 0 }) {
  const { settings, enemyPack } = config;
  const { card, canvas, ctx } = boardCard('play-shooter', width * 2, height * 2, '編隊シューティングの盤面', 'FLIGHT FIELD', settings.autoFire ? '自動射撃' : '手動射撃');
  ctx.scale(2, 2);
  const sprites = {};
  const names = {};
  for (const [index, role] of ['scout', 'heavy', 'mid', 'boss'].entries()) {
    const image = new Image();
    image.src = assetUrl('./enemies/' + enemyPack + '/' + role + '.webp');
    sprites[role] = image;
    names[role] = enemyPacks[enemyPack].names[index];
  }
  const layout = el('div', 'shooter-layout');
  const gallery = makeGallery();
  gallery.caption.textContent = '撃破で変化する絵';
  const controls = el('div', 'play-controls');
  const notice = el('p', 'hint play-notice');
  notice.setAttribute('role', 'status');
  layout.append(card, gallery.element);
  area.append(layout, controls);
  const stats = statRow(status, ['ステージ進行', '耐久値', '報酬の表示', 'かすり']);
  const reserved = new Set(settings.highlightTiles);
  const nextTiles = Array.from({ length: tileCount }, (_, index) => index).filter(index => !reserved.has(index));
  const stars = Array.from({ length: 92 }, (_, index) => ({
    x: (index * 101.938) % width, y: (index * 39.33) % height, size: index % 7 ? .7 : 1.4, speed: 13 + index % 5 * 8,
  }));
  const bullets = [];
  const beams = [];
  const drops = [];
  const fire = [];
  const particles = [];
  const ship = { x: width / 2, target: width / 2, y: height - 35, lives: settings.lives, flash: 0, shield: 0, power: null, powerTime: 0 };
  let enemies;
  let phase = 0;
  let elapsed = 0;
  let phaseTime = 0;
  let shotTime = 0;
  let hostileTime;
  let drag;
  let waveNumber = 0;
  let formation = 0;
  let waveBorn = 0;
  let revealed = 0;
  let escortTime = 0;
  let weakTime = 0;
  let graze = 0;
  let kills = 0;
  let streak = 0;
  let maxCombo = 0;
  let lastKill = -5;
  let usedRescue = false;
  let noticeEnd = 0;
  let volley = 0;
  let ended = false;

  function announce(message) {
    notice.textContent = message;
    noticeEnd = elapsed + 2.4;
  }

  function result(won) {
    if (ended) return;
    ended = true;
    const progress = won ? 100 : Math.floor(100 * revealed / tileCount);
    finish(won, won ? '中ボス2体と大ボスを撃破しました。' : 'ステージの報酬を ' + progress + '% 表示しました。', {
      progress, misses: settings.lives - ship.lives, combo: maxCombo,
    });
  }

  function appendEnemy(role, options) {
    const enemy = makeEnemy(role, { born: elapsed, ...options });
    enemies.push(Object.assign(enemy, placeEnemy(enemy, elapsed)));
  }

  function spawnWave() {
    formation = (level + waveNumber++) % formations.length;
    waveBorn = elapsed;
    enemies = [];
    const { types } = formations[formation];
    types.forEach((role, index) => appendEnemy(role, { formation, index, count: types.length }));
  }

  function startPhase() {
    const kind = phases[phase];
    bullets.length = beams.length = fire.length = 0;
    hostileTime = 1.25;
    phaseTime = 0;
    if (kind === 'wave') spawnWave();
    else {
      enemies = [];
      appendEnemy(kind, { hp: kind === 'mid' ? settings.midBossHp : settings.bossHp, index: phase === 3 ? 1 : 0 });
      escortTime = .65;
      weakTime = 0;
      sfx('alert');
    }
  }

  function revealTile() {
    if (revealed >= tileCap(phase) || !nextTiles.length) return false;
    const [index] = nextTiles.splice(Math.floor(Math.random() * nextTiles.length), 1);
    revealed++;
    void gallery.reveal(index);
    return true;
  }

  function shoot() {
    if (elapsed - shotTime < .13) return;
    shotTime = elapsed;
    const spread = ship.power === 'spread' ? [-105, 0, 105] : [0];
    for (const dx of spread) fire.push({ x: ship.x, y: ship.y - 16, dx, pierced: ship.power === 'pierce' ? new Set() : null });
  }

  function launch(enemy, type) {
    if (type === 'laser') {
      beams.push({ x: limit(ship.x, 18, width - 18), age: 0 });
      sfx('turn');
      return;
    }
    const aim = Math.atan2(ship.x - enemy.x, ship.y - enemy.y);
    const angle = type === 'spread' || type === 'wave' ? 0 : aim;
    const angles = type === 'spread' ? [-.57, -.29, 0, .29, .57] : type === 'wave' ? [-.3, .3] : [0];
    const speed = settings.bulletSpeed * (type === 'orb' ? .59 : 1);
    for (const offset of angles) bullets.push({
      x: enemy.x, y: enemy.y + 13, type, age: 0, radius: type === 'orb' ? 9 : 3.5, hp: type === 'orb' ? 2 : 0,
      dx: Math.sin(angle + offset) * speed, dy: Math.cos(angle + offset) * speed,
    });
  }

  function hostile() {
    const kind = phases[phase];
    const ready = enemies.filter(enemy => enemy.hp > 0 && enemy.x > 16 && enemy.x < width - 16 && !shieldClosed(enemy, elapsed - enemy.born));
    const enemy = kind === 'wave' ? ready[Math.floor(Math.random() * ready.length)] : enemies[0];
    if (!enemy) { hostileTime = .25; return; }
    volley++;
    const type = kind === 'boss' ? bossPattern(enemy.hp, enemy.maxHp)
      : kind === 'mid' ? (volley % 2 ? 'orb' : phase === 3 ? 'wave' : 'spread')
      : enemy.role === 'splitter' ? 'orb' : enemy.role === 'returner' || formation === 2 ? 'wave' : formation === 3 ? 'spread' : 'aim';
    launch(enemy, type);
    hostileTime = type === 'laser' ? 1.55 : kind === 'wave' ? .9 - .09 * Math.floor(phase / 2) : .78;
    hostileTime *= settings.volleyInterval ?? 1;
  }

  function defeated(enemy) {
    for (let i = 0; i < 12; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 30 + Math.random() * 85;
      particles.push({ x: enemy.x, y: enemy.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, ttl: .3 + Math.random() * .22 });
    }
    streak = elapsed - lastKill <= 3.5 ? streak + 1 : 1;
    lastKill = elapsed;
    maxCombo = Math.max(maxCombo, streak);
    if (enemy.role === 'boss') { result(true); return; }
    sfx(enemy.role === 'mid' ? 'good' : 'hit', streak);
    if (enemy.role === 'splitter') {
      for (const side of [-1, 1]) appendEnemy('fragment', { side, fromX: enemy.x, fromY: enemy.y });
    }
    revealTile();
    if (enemy.role === 'mid') { phase++; startPhase(); return; }
    if (++kills % 7 === 0) {
      drops.push({ x: enemy.x, y: enemy.y, type: ['spread', 'pierce', 'shield'][(Math.floor(kills / 7) - 1 + level) % 3] });
    }
    if (phases[phase] === 'boss') {
      weakTime = 4;
      announce('護衛撃破・ボスへのダメージ2倍');
    }
  }

  function hurt() {
    if (ship.flash || ship.shield) return;
    ship.flash = 1.45;
    ship.lives--;
    streak = 0;
    sfx('hurt');
    if (!ship.lives) { result(false); return; }
    if (ship.lives === 1 && !usedRescue) {
      usedRescue = true;
      ship.shield = 3;
      announce('緊急シールド');
    }
  }

  function moveHazards(dt) {
    for (let i = bullets.length - 1; i >= 0; i--) {
      const bullet = bullets[i];
      bullet.age += dt;
      bullet.x += (bullet.dx + (bullet.type === 'wave' ? Math.sin(bullet.age * 10) * 95 : 0)) * dt;
      bullet.y += bullet.dy * dt;
      const near = distance(ship, bullet);
      if (near < bullet.radius + 8) {
        bullets.splice(i, 1);
        hurt();
        if (ended) return;
      } else if (!bullet.grazed && !ship.flash && !ship.shield && near < bullet.radius + 23) {
        bullet.grazed = true;
        graze += 20;
        if (graze === 100) {
          bullets.length = 0;
          graze = 0;
          announce('かすりゲージ満タン・弾を消去');
          sfx('good');
          break;
        }
      } else if (bullet.x < -12 || bullet.x > width + 12 || bullet.y > height + 12) bullets.splice(i, 1);
    }
    for (let i = beams.length - 1; i >= 0; i--) {
      const beam = beams[i];
      beam.age += dt;
      if (beam.age >= 1.03) beams.splice(i, 1);
      else if (beam.age >= .8 && Math.abs(beam.x - ship.x) < 16) hurt();
      if (ended) return;
    }
  }

  function advanceShots(dt) {
    for (let i = fire.length - 1; i >= 0; i--) {
      const shot = fire[i];
      shot.x += shot.dx * dt;
      shot.y -= 340 * dt;
      if (shot.y < -5 || shot.x < 0 || shot.x > width) { fire.splice(i, 1); continue; }
      const orb = bullets.findIndex(bullet => bullet.hp && distance(shot, bullet) < bullet.radius + 3);
      if (orb !== -1) {
        if (--bullets[orb].hp === 0) bullets.splice(orb, 1);
        fire.splice(i, 1);
        continue;
      }
      const enemy = enemies.find(enemy => enemy.hp > 0 && !shot.pierced?.has(enemy) && distance(shot, enemy) < roles[enemy.role].size * .38);
      if (!enemy) continue;
      const blocked = shieldClosed(enemy, elapsed - enemy.born);
      if (!shot.pierced || blocked) fire.splice(i, 1);
      if (blocked) continue;
      shot.pierced?.add(enemy);
      if (enemy.role === 'returner' && (!enemy.lastReturn || elapsed - enemy.lastReturn > .65)) {
        enemy.lastReturn = elapsed;
        launch(enemy, 'aim');
      }
      enemy.hp -= enemy.role === 'boss' && weakTime > 0 ? 2 : 1;
      if (enemy.hp > 0) continue;
      const before = phase;
      defeated(enemy);
      if (ended || phase !== before) return;
    }
  }

  function updateStats() {
    const percent = Math.floor(100 * revealed / tileCount) + '%';
    stats(phaseNames[phase], ship.lives, percent, graze + '%');
    if (gallery.progress.textContent !== percent) gallery.progress.textContent = percent;
  }

  function step(dt) {
    if (ended) return;
    elapsed += dt;
    phaseTime += dt;
    if (notice.textContent && elapsed > noticeEnd) notice.textContent = '';
    ship.flash = Math.max(0, ship.flash - dt);
    ship.shield = Math.max(0, ship.shield - dt);
    weakTime = Math.max(0, weakTime - dt);
    if ((ship.powerTime -= dt) <= 0) ship.power = null;
    const steer = Number(held.has('ArrowRight')) - Number(held.has('ArrowLeft'));
    if (steer) ship.target = limit(ship.x + steer * 60, 18, width - 18);
    ship.x += limit(ship.target - ship.x, -430 * dt, 430 * dt);
    if (settings.autoFire || held.has(' ')) shoot();
    if (phases[phase] === 'boss' && (escortTime -= dt) <= 0) {
      enemies = enemies.filter(enemy => enemy.hp > 0);
      if (enemies.length === 1) for (const [index, side] of [[0, -1], [1, 1]]) appendEnemy('scout', { index, side });
      escortTime = 4.5;
    }
    for (const enemy of enemies) {
      if (enemy.hp <= 0) continue;
      Object.assign(enemy, placeEnemy(enemy, elapsed));
      if (enemy.role === 'fragment' && enemy.y > height + 30) { enemy.hp = 0; waveBorn = -Infinity; }
    }
    hostileTime -= dt;
    if (hostileTime <= 0) hostile();
    moveHazards(dt);
    if (ended) return;
    advanceShots(dt);
    if (ended) return;
    for (let i = drops.length - 1; i >= 0; i--) {
      const drop = drops[i];
      drop.y += 82 * dt;
      if (distance(drop, ship) < 23) {
        if (drop.type === 'shield') ship.shield = 6;
        else { ship.power = drop.type; ship.powerTime = 7; }
        announce(powerNames[drop.type] + 'を獲得');
        sfx('good');
        drops.splice(i, 1);
      } else if (drop.y > height + 20) drops.splice(i, 1);
    }
    for (let i = particles.length - 1; i >= 0; i--) {
      const part = particles[i];
      part.x += part.vx * dt;
      part.y += part.vy * dt;
      part.ttl -= dt;
      if (part.ttl <= 0) particles.splice(i, 1);
    }
    if (phases[phase] === 'wave') {
      if (!enemies.some(enemy => enemy.hp > 0)) {
        if (elapsed - waveBorn <= 10 && revealTile()) announce('速攻ボーナス・報酬タイル +1');
        if (phaseTime >= settings.waveSeconds) { phase++; startPhase(); }
        else spawnWave();
      } else if (phaseTime >= settings.waveSeconds) { phase++; startPhase(); }
    }
    updateStats();
  }

  function circle(x, y, radius, color, outline = false) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    if (outline) { ctx.strokeStyle = color; ctx.lineWidth = 1.8; ctx.stroke(); }
    else { ctx.fillStyle = color; ctx.fill(); }
  }

  function drawEnemy(enemy) {
    const { x, y, role } = enemy;
    const { sprite: art, size, mark } = roles[role];
    const image = sprites[art];
    if (image.complete && image.naturalWidth) {
      const w = size * Math.min(1, image.naturalWidth / image.naturalHeight);
      const h = size * Math.min(1, image.naturalHeight / image.naturalWidth);
      ctx.drawImage(image, x - w / 2, y - h / 2, w, h);
    } else circle(x, y, size * .33, palette.danger);
    if (shieldClosed(enemy, elapsed - enemy.born)) circle(x, y, size * .53, palette.signal, true);
    if (mark) {
      ctx.fillStyle = palette['field-text'];
      ctx.font = 'bold 11px system-ui';
      ctx.fillText(mark, x, y + size * .53 + 6);
    }
  }

  function draw() {
    const gradient = ctx.createLinearGradient(0, 0, width, height);
    gradient.addColorStop(0, palette.field);
    gradient.addColorStop(.55, palette['screen-haze']);
    gradient.addColorStop(1, palette.field);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
    ctx.globalAlpha = .32;
    ctx.strokeStyle = palette.grid;
    for (let band = 0; band < 5; band++) {
      ctx.beginPath();
      ctx.ellipse(width / 2, 170, 55 + band * 43, 99 + band * 41, -.25, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = palette['field-text'];
    for (const { x, speed, y, size } of stars) ctx.fillRect(x, (y + elapsed * speed) % height, size, size);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = palette['field-edge'];
    ctx.strokeRect(7.5, 7.5, width - 15, height - 15);
    ctx.textAlign = 'center';
    ctx.fillStyle = palette['field-text'];
    ctx.font = '700 12px system-ui';
    const kind = phases[phase];
    const boss = enemies[0];
    ctx.fillText(kind === 'wave' ? formations[formation].name : names[kind] + (weakTime ? '　装甲低下' : ''), width / 2, 24);
    if (kind !== 'wave') {
      ctx.fillStyle = palette['field-edge'];
      ctx.fillRect(112, 30, 126, 4);
      ctx.fillStyle = palette.danger;
      ctx.fillRect(112, 30, 126 * Math.max(0, boss.hp) / boss.maxHp, 4);
    }
    for (const enemy of enemies) if (enemy.hp > 0) drawEnemy(enemy);
    for (const beam of beams) {
      const fired = beam.age >= .8;
      ctx.save();
      ctx.strokeStyle = palette.danger;
      ctx.globalAlpha = fired ? .75 : .55 + Math.sin(beam.age * 25) * .24;
      ctx.lineWidth = fired ? 24 : 2;
      ctx.setLineDash(fired ? [] : [5, 6]);
      ctx.beginPath(); ctx.moveTo(beam.x, 45); ctx.lineTo(beam.x, height); ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = palette.signal;
    for (const missile of fire) ctx.fillRect(missile.x - 1.5, missile.y, 3, 12);
    for (const bullet of bullets) circle(bullet.x, bullet.y, bullet.radius, palette.danger, bullet.type === 'orb');
    for (const drop of drops) {
      circle(drop.x, drop.y, 11, palette.signal);
      ctx.fillStyle = palette.field;
      ctx.font = '800 13px system-ui';
      ctx.fillText(powerSymbols[drop.type], drop.x, drop.y + 4);
    }
    ctx.fillStyle = palette['field-text'];
    for (const { x, y, ttl } of particles) {
      ctx.globalAlpha = Math.min(1, ttl * 3);
      ctx.fillRect(x, y, 2, 2);
    }
    ctx.globalAlpha = 1;
    ctx.save();
    ctx.translate(ship.x, ship.y);
    if (ship.flash && Math.floor(elapsed * 13) % 2) ctx.globalAlpha = .3;
    ctx.shadowColor = palette.signal;
    ctx.shadowBlur = 12;
    ctx.fillStyle = palette.signal;
    ctx.beginPath();
    ctx.moveTo(0, -16); ctx.lineTo(16, 11); ctx.lineTo(5, 5); ctx.lineTo(0, 14); ctx.lineTo(-5, 5); ctx.lineTo(-16, 11);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    circle(0, 0, 3.7, palette.field);
    ctx.fillStyle = palette['field-text'];
    ctx.fillRect(-1.5, 15, 3, 6 + Math.sin(elapsed * 25) * 2);
    if (ship.shield) circle(0, 0, 22, palette.signal, true);
    ctx.restore();
  }

  const move = event => {
    if (!isRunning() || drag?.id !== event.pointerId) return;
    const bounds = drag.surface.getBoundingClientRect();
    ship.target = limit((event.clientX - bounds.left) / bounds.width * width, 18, width - 18);
  };
  layout.addEventListener('pointerdown', event => {
    if (!isRunning() || event.button !== 0 || drag || event.target.closest('button, a')) return;
    const surface = gallery.element.contains(event.target) ? gallery.element : canvas;
    drag = { id: event.pointerId, surface };
    layout.setPointerCapture(drag.id);
    move(event);
  }, { signal });
  layout.addEventListener('pointermove', move, { signal });
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) layout.addEventListener(event, e => {
    if (drag?.id === e.pointerId) drag = undefined;
  }, { signal });
  const release = () => {
    const id = drag?.id;
    drag = undefined;
    if (id !== undefined && layout.hasPointerCapture(id)) layout.releasePointerCapture(id);
    ship.target = ship.x;
  };
  document.addEventListener('visibilitychange', release, { signal });
  const held = heldKeys(signal);
  if (!settings.autoFire) connectTouch(controls, [{ icon: '✦', label: 'ショット', act: shoot, repeat: 130 }], isRunning, signal);
  controls.append(el('p', 'hint', '盤面や画像を左右になぞって機体を移動'), notice);
  startPhase();
  updateStats();
  const pause = loop(step, draw, signal);
  return value => { release(); pause(value); };
}
