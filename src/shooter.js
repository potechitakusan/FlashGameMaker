import { enemyPacks, tileCount } from './catalog.js';
import { sfx } from './sound.js';
import { boardCard, connectTouch, el, heldKeys, loop, statRow } from './ui.js';

const width = 350;
const height = 372;
const phases = ['wave', 'mid', 'wave', 'mid', 'wave', 'boss'];
const sizes = { scout: 45, heavy: 48, mid: 108, boss: 150 };
const limit = (value, minimum, maximum) => Math.max(minimum, Math.min(maximum, value));

export function tileCap(phase) { return phases[phase] === 'boss' ? tileCount - 1 : tileCount / 2; }

export function mount({ config, area, status, signal, palette, isRunning, makeGallery, finish }) {
  const { settings, enemyPack } = config;
  const { card, canvas, ctx } = boardCard('play-shooter', width, height, '編隊シューティングの盤面', 'FLIGHT FIELD', settings.autoFire ? '自動射撃' : '手動射撃');
  const roleNames = Object.fromEntries(Object.keys(sizes).map((role, index) => [role, enemyPacks[enemyPack].names[index]]));
  const sprites = Object.fromEntries(Object.keys(sizes).map(role => {
    const sprite = new Image();
    sprite.src = new URL(`./enemies/${enemyPack}/${role}.webp`, import.meta.url).href;
    return [role, sprite];
  }));
  const layout = el('div', 'shooter-layout');
  const gallery = makeGallery();
  gallery.caption.textContent = '撃破で変化する絵';
  const controls = el('div', 'play-controls');
  layout.append(card, gallery.element);
  area.append(layout, controls);
  const stats = statRow(status, ['ステージ進行', '耐久値', '報酬の表示']);
  const nextTiles = Array.from({ length: tileCount }, (_, index) => index);
  const stars = Array.from({ length: 92 }, (_, index) => ({
    x: (index * 101.938) % width, y: (index * 39.33) % height, size: index % 7 ? .7 : 1.4, speed: 13 + index % 5 * 8,
  }));
  const bullets = [];
  const fire = [];
  const particles = [];
  const ship = { x: width / 2, target: width / 2, y: height - 35, lives: settings.lives, flash: 0 };
  let enemies;
  let phase = 0;
  let elapsed = 0;
  let waveTime;
  let shotTime = 0;
  let hostileTime;
  let cursor;
  let waveNumber = 0;
  let revealed = 0;
  let escortTime = 0;

  function spawnWave() {
    waveNumber++;
    enemies = Array.from({ length: 9 }, (_, i) => {
      const row = Math.floor(i / 5);
      const column = i % 5;
      const role = row ? 'heavy' : 'scout';
      return { role, hp: row ? 2 : 1, maxHp: row ? 2 : 1, x: 65 + column * 56 + row * 27, y: 72 + row * 51, index: i, row };
    });
  }

  function startPhase() {
    const role = phases[phase];
    bullets.length = 0;
    fire.length = 0;
    hostileTime = 1.25;
    waveTime = 0;
    if (role === 'wave') spawnWave();
    else {
      const hp = role === 'mid' ? settings.midBossHp : settings.bossHp;
      enemies = [{ role, hp, maxHp: hp, x: width / 2, y: 110, index: 0 }];
      escortTime = .4;
      sfx('alert');
    }
  }

  function drawShip() {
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
    ctx.fillStyle = palette.field;
    ctx.beginPath();
    ctx.ellipse(0, 0, 3.5, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = palette['field-text'];
    ctx.fillRect(-1.5, 15, 3, 6 + Math.sin(elapsed * 25) * 2);
    ctx.restore();
  }

  function drawEnemy(enemy) {
    const { x, y, role } = enemy;
    const size = sizes[role];
    const sprite = sprites[role];
    if (sprite.complete && sprite.naturalWidth) {
      const w = size * Math.min(1, sprite.naturalWidth / sprite.naturalHeight);
      const h = size * Math.min(1, sprite.naturalHeight / sprite.naturalWidth);
      ctx.drawImage(sprite, x - w / 2, y - h / 2, w, h);
    } else {
      ctx.fillStyle = palette.danger;
      ctx.beginPath();
      ctx.ellipse(x, y, size * .39, size * .26, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function paintBackground() {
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
    ctx.fillStyle = palette['field-text'];
    ctx.font = '700 10px ui-monospace, monospace';
    ctx.textAlign = 'center';
    const role = phases[phase];
    if (role === 'wave') ctx.fillText(`SECTOR 0${Math.floor(phase / 2) + 1}  /  FORMATION ${String(waveNumber).padStart(2, '0')}`, width / 2, 24);
    else {
      const enemy = enemies[0];
      ctx.fillText(roleNames[role], width / 2, 25);
      ctx.fillStyle = palette['field-edge'];
      ctx.fillRect(112, 30, 126, 4);
      ctx.fillStyle = palette.danger;
      ctx.fillRect(112, 30, 126 * enemy.hp / enemy.maxHp, 4);
    }
    ctx.textAlign = 'start';
  }

  function shoot(automatic = false) {
    if (!automatic && elapsed - shotTime < .12) return;
    shotTime = elapsed;
    fire.push({ x: ship.x, y: ship.y - 16 });
  }

  function moveEnemy(enemy) {
    if (enemy.role === 'boss' || enemy.role === 'mid') {
      const range = enemy.role === 'boss' ? 62 : 81;
      enemy.x = width / 2 + Math.sin(waveTime * .85) * range;
      enemy.y = 107 + Math.sin(waveTime * 1.56) * 24;
      return;
    }
    enemy.x = 65 + (enemy.index % 5) * 56 + enemy.row * 27 + Math.sin(waveTime * 1.4 + enemy.row) * 32;
    enemy.y = 72 + enemy.row * 51 + Math.sin(waveTime * 1.7 + enemy.index * .48) * 16;
  }

  function hostile() {
    const role = phases[phase];
    const ready = enemies.filter(enemy => enemy.hp > 0);
    const enemy = ready[Math.floor(Math.random() * ready.length)];
    if (!enemy) return;
    const angle = Math.atan2(ship.x - enemy.x, ship.y - enemy.y);
    const angles = role === 'boss' ? [-.5, -.25, 0, .25, .5] : role === 'mid' ? [-.27, 0, .27] : [0];
    for (const offset of angles) {
      bullets.push({ x: enemy.x, y: enemy.y + 12,
        dx: Math.sin(angle + offset) * settings.bulletSpeed, dy: Math.cos(angle + offset) * settings.bulletSpeed });
    }
    hostileTime = role === 'wave' ? .82 - .10 * Math.floor(phase / 2) : role === 'mid' ? .74 : .62;
  }

  function hit(enemy) {
    for (let i = 0; i < 12; i++) {
      const angle = Math.random() * Math.PI * 2;
      const distance = 30 + Math.random() * 85;
      particles.push({ x: enemy.x, y: enemy.y, vx: Math.cos(angle) * distance, vy: Math.sin(angle) * distance, ttl: .3 + Math.random() * .22 });
    }
    if (enemy.role === 'boss') {
      finish(true, '中ボス2体と大ボスを撃破しました。');
      return;
    }
    sfx(enemy.role === 'mid' ? 'good' : 'hit');
    if (revealed < tileCap(phase)) {
      const [index] = nextTiles.splice(Math.floor(Math.random() * nextTiles.length), 1);
      revealed++;
      void gallery.reveal(index);
    }
    if (enemy.role === 'mid') {
      phase++;
      startPhase();
    }
  }

  function updateStats() {
    const percent = `${Math.floor(100 * revealed / tileCount)}%`;
    const stage = ['編隊 1', '中ボス 1', '編隊 2', '中ボス 2', '編隊 3', '大ボス'][phase];
    stats(stage, ship.lives, percent);
    if (gallery.progress.textContent !== percent) gallery.progress.textContent = percent;
  }

  function step(dt) {
    elapsed += dt;
    waveTime += dt;
    ship.flash = Math.max(0, ship.flash - dt);
    const steer = (held.has('ArrowRight') ? 1 : 0) - (held.has('ArrowLeft') ? 1 : 0);
    if (steer) ship.target = limit(ship.x + steer * 60, 18, width - 18);
    if (!settings.autoFire && held.has(' ')) shoot();
    ship.x += limit(ship.target - ship.x, -430 * dt, 430 * dt);
    if (settings.autoFire && elapsed - shotTime >= .13) shoot(true);
    if (phases[phase] === 'boss' && (escortTime -= dt) <= 0) {
      enemies = enemies.filter(enemy => enemy.hp > 0);
      if (enemies.length === 1) {
        for (const index of [0, 4]) enemies.push({ role: 'scout', hp: 1, maxHp: 1, x: 65 + index * 56, y: 72, index, row: 0 });
      }
      escortTime = 4;
    }
    for (const enemy of enemies) moveEnemy(enemy);
    hostileTime -= dt;
    if (hostileTime <= 0) hostile();
    for (let i = bullets.length - 1; i >= 0; i--) {
      const bullet = bullets[i];
      bullet.x += bullet.dx * dt;
      bullet.y += bullet.dy * dt;
      if (!ship.flash && Math.hypot(ship.x - bullet.x, ship.y - bullet.y) < 11) {
        bullets.splice(i, 1);
        ship.flash = 1.45;
        ship.lives--;
        sfx('hurt');
        if (!ship.lives) { finish(false, `ステージの報酬を ${Math.floor(100 * revealed / tileCount)}% 表示しました。`); return; }
      } else if (bullet.x < -5 || bullet.x > width + 5 || bullet.y > height + 5 || bullet.y < -5) bullets.splice(i, 1);
    }
    for (let i = fire.length - 1; i >= 0; i--) {
      const missile = fire[i];
      missile.y -= 340 * dt;
      const enemy = enemies.find(enemy => enemy.hp > 0 && Math.hypot(missile.x - enemy.x, missile.y - enemy.y) < sizes[enemy.role] * .39);
      if (enemy || missile.y < -5) fire.splice(i, 1);
      if (enemy && --enemy.hp === 0) {
        const before = phase;
        hit(enemy);
        if (signal.aborted || before !== phase) return;
      }
    }
    for (let i = particles.length - 1; i >= 0; i--) {
      const part = particles[i];
      part.x += part.vx * dt;
      part.y += part.vy * dt;
      part.ttl -= dt;
      if (part.ttl <= 0) particles.splice(i, 1);
    }
    if (phases[phase] === 'wave') {
      if (waveTime >= settings.waveSeconds) { phase++; startPhase(); }
      else if (!enemies.some(enemy => enemy.hp)) spawnWave();
    }
    updateStats();
  }

  function draw() {
    paintBackground();
    for (const enemy of enemies) if (enemy.hp > 0) drawEnemy(enemy);
    ctx.fillStyle = palette.signal;
    for (const missile of fire) ctx.fillRect(missile.x - 1.5, missile.y, 3, 12);
    ctx.fillStyle = palette.danger;
    for (const bullet of bullets) {
      ctx.beginPath();
      ctx.arc(bullet.x, bullet.y, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = palette['field-text'];
    for (const { x, y, ttl } of particles) {
      ctx.globalAlpha = Math.min(1, ttl * 3);
      ctx.fillRect(x, y, 2, 2);
    }
    ctx.globalAlpha = 1;
    drawShip();
  }

  const move = event => {
    if (!isRunning() || cursor !== event.pointerId) return;
    const bounds = canvas.getBoundingClientRect();
    ship.target = limit((event.clientX - bounds.left) / bounds.width * width, 18, width - 18);
  };
  canvas.addEventListener('pointerdown', event => {
    if (!isRunning() || event.button !== 0 || cursor !== undefined) return;
    cursor = event.pointerId;
    canvas.setPointerCapture(cursor);
    move(event);
  }, { signal });
  canvas.addEventListener('pointermove', move, { signal });
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(event, e => {
    if (cursor === e.pointerId) cursor = undefined;
  }, { signal });
  document.addEventListener('visibilitychange', () => { cursor = undefined; ship.target = ship.x; }, { signal });
  const held = heldKeys(signal);
  if (!settings.autoFire) connectTouch(controls, [{ icon: '✦', label: 'ショット', act: () => shoot(), repeat: 130 }], isRunning, signal);
  controls.append(el('p', 'hint', '盤面を左右になぞって機体を移動'));
  startPhase();
  updateStats();
  const pause = loop(step, draw, signal);
  return value => { cursor = undefined; ship.target = ship.x; pause(value); };
}
