import { puzzleView, range } from './puzzle-ui.js';
import { el, loop } from './ui.js';
import { sfx } from './sound.js';

export const field = { width: 360, height: 320 };
export const blastRadius = Math.sqrt(.4 * field.width * field.height / Math.PI);
const hues = [164, 192, 230, 287, 340, 42];
const duration = 1.08;
const orbSpeed = 46;
export function rippleRound(level) {
  return {
    orbs: range(24).map(i => {
      const angle = Math.random() * 2 * Math.PI;
      const v = orbSpeed * (.8 + Math.random() * .4);
      return { x: 9 + Math.random() * (field.width - 18), y: 9 + Math.random() * (field.height - 18), vx: Math.cos(angle) * v, vy: Math.sin(angle) * v, hue: hues[i % hues.length], alive: true };
    }),
    waves: [], rippleReady: true, goal: [10, 18, 22][level - 1], hits: 0, radius: 59,
    blastsLeft: 10, blasts: [],
  };
}
export function fireRipple(state, x, y) {
  if (!state.rippleReady) return false;
  state.rippleReady = false;
  state.waves.push({ x, y, hue: 48, age: 0, radius: 0 });
  return true;
}
export function fireBlast(state, x, y) {
  if (!state.waves.length || !state.blastsLeft) return false;
  state.blastsLeft--;
  state.blasts.push({ x, y, age: 0 });
  for (const orb of state.orbs) {
    const dx = orb.x - x, dy = orb.y - y;
    const distance = Math.hypot(dx, dy);
    if (!orb.alive || distance > blastRadius) continue;
    const speed = Math.hypot(orb.vx, orb.vy) || orbSpeed;
    // Exactly at the centre, push along the bubble's current heading.
    const angle = distance ? Math.atan2(dy, dx) : Math.atan2(orb.vy, orb.vx);
    orb.vx = speed * Math.cos(angle);
    orb.vy = speed * Math.sin(angle);
    orb.boost = 2.5 + 6 * (1 - distance / blastRadius);
  }
  return true;
}
export function rippleStep(state, dt) {
  if (state.blasts.length) {
    for (const blast of state.blasts) blast.age += dt;
    state.blasts = state.blasts.filter(blast => blast.age < .55);
  }
  for (const wave of state.waves) {
    wave.age += dt;
    wave.radius = Math.min(1, wave.age / .47) * state.radius;
  }
  state.waves = state.waves.filter(w => w.age < duration);
  for (const orb of state.orbs) {
    if (!orb.alive) continue;
    const travel = dt * (1 + (orb.boost ?? 0));
    if (orb.boost) orb.boost *= Math.exp(-4 * dt);
    orb.x += travel * orb.vx; orb.y += travel * orb.vy;
    if (orb.x < 7 || orb.x > field.width - 7) {
      orb.x = Math.max(7, Math.min(field.width - 7, orb.x)); orb.vx *= -1;
    }
    if (orb.y < 7 || orb.y > field.height - 7) {
      orb.y = Math.max(7, Math.min(field.height - 7, orb.y)); orb.vy *= -1;
    }
    if (state.waves.some(w => Math.hypot(orb.x - w.x, orb.y - w.y) <= w.radius + 6)) {
      orb.alive = false; state.hits++;
      state.waves.push({ x: orb.x, y: orb.y, hue: orb.hue, age: 0, radius: 0 });
    }
  }
}
export function mount(ctx) {
  const state = rippleRound(ctx.config.settings.level);
  const view = puzzleView(ctx, ['弾いた泡', '残り波紋', '残り爆風'], '最初のタップで波紋を起こそう');
  view.note.textContent = '泡の集まる先を狙おう。2回目からは爆風に切り替わります。';
  const canvas = el('canvas', 'ripple-field');
  canvas.width = field.width * 2; canvas.height = field.height * 2; canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', '波紋の盤面。矢印キーで照準を移動。スペースで最初に波紋、続けて爆風を起こします');
  view.board.append(canvas);
  const brush = canvas.getContext('2d');
  brush.scale(2, 2);
  const aim = { x: field.width / 2, y: field.height / 2 };
  let showAim = false;
  function update() { view.stats(state.hits + ' / ' + state.goal, state.rippleReady ? '1回' : '0回', state.blastsLeft + '回'); }
  function fire(x, y) {
    if (fireRipple(state, x, y)) {
      sfx('tap');
      view.prompt.textContent = 'タップで爆風を起こそう';
      view.note.textContent = '泡の後ろをタップして、波紋の中へ押し込もう。';
    } else if (fireBlast(state, x, y)) {
      sfx('drop');
      if (!state.blastsLeft) {
        view.prompt.textContent = '連鎖を見届けよう';
        view.note.textContent = '爆風を使い切りました。波紋に触れた泡は弾けます。';
      }
    } else return;
    update();
  }
  canvas.addEventListener('pointerdown', e => {
    if (!ctx.isRunning() || !e.isPrimary || e.button !== 0) return;
    const box = canvas.getBoundingClientRect();
    showAim = false; fire((e.clientX - box.left) * field.width / box.width, (e.clientY - box.top) * field.height / box.height);
  });
  view.key(e => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(e.key) || document.activeElement?.closest('button')) return;
    e.preventDefault(); showAim = true;
    aim.x = Math.min(field.width, Math.max(0, aim.x + 18 * ((e.key === 'ArrowRight') - (e.key === 'ArrowLeft'))));
    aim.y = Math.min(field.height, Math.max(0, aim.y + 18 * ((e.key === 'ArrowDown') - (e.key === 'ArrowUp'))));
    if (e.key === ' ') fire(aim.x, aim.y);
  });
  function circle(x, y, r) { brush.beginPath(); brush.arc(x, y, r, 0, Math.PI * 2); }
  function draw() {
    brush.clearRect(0, 0, field.width, field.height);
    for (const orb of state.orbs) if (orb.alive) {
      const tint = 'hsl(' + orb.hue + ' 88% 73%)';
      brush.shadowBlur = 15; brush.shadowColor = tint; brush.fillStyle = tint;
      circle(orb.x, orb.y, 6); brush.fill(); brush.shadowBlur = 0;
      brush.fillStyle = '#fff'; circle(orb.x - 1.6, orb.y - 2, 1.6); brush.fill();
    }
    for (const wave of state.waves) {
      const alpha = 1 - wave.age / duration;
      brush.fillStyle = 'hsla(' + wave.hue + ',90%,66%,' + (.17 * alpha) + ')';
      brush.strokeStyle = 'hsla(' + wave.hue + ',95%,78%,' + alpha + ')';
      brush.lineWidth = 2; circle(wave.x, wave.y, wave.radius); brush.fill(); brush.stroke();
      circle(wave.x, wave.y, wave.radius * .83); brush.stroke();
    }
    for (const { x, y, age } of state.blasts) {
      const t = age / .55;
      const radius = blastRadius * (1 - (1 - t) ** 2);
      brush.strokeStyle = 'rgba(255,213,137,' + (1 - t) + ')';
      brush.lineWidth = 3; circle(x, y, radius); brush.stroke();
      brush.beginPath();
      for (let i = 0; i < 12; i++) {
        const angle = i * Math.PI / 6;
        const dx = Math.cos(angle) * radius, dy = Math.sin(angle) * radius;
        brush.moveTo(x + .75 * dx, y + .75 * dy); brush.lineTo(x + dx, y + dy);
      }
      brush.stroke();
    }
    if (showAim) {
      if (!state.rippleReady && state.blastsLeft) {
        brush.strokeStyle = '#ffdc9a'; brush.setLineDash([4, 5]);
        circle(aim.x, aim.y, blastRadius); brush.stroke(); brush.setLineDash([]);
      }
      brush.strokeStyle = '#fff'; brush.lineWidth = 1.6; circle(aim.x, aim.y, 9); brush.stroke();
      brush.fillStyle = '#fff'; circle(aim.x, aim.y, 2); brush.fill();
    }
  }
  update();
  return loop(dt => {
    const before = state.hits;
    rippleStep(state, dt);
    if (state.hits !== before) { sfx('reveal', state.hits); view.progress(state.hits); update(); }
    if (state.hits >= state.goal || (!state.rippleReady && !state.waves.length)) ctx.finish(state.hits >= state.goal, state.hits + '個の泡を弾きました（目標' + state.goal + '個）。', { progress: Math.min(100, state.hits / state.goal * 100), combo: state.hits, misses: Number(state.hits < state.goal) });
  }, draw, ctx.signal);
}
