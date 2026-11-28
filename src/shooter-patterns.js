export const fieldWidth = 350;
export const roles = {
  scout: { sprite: 'scout', size: 43, hp: 1 }, diver: { sprite: 'scout', size: 40, hp: 1, mark: '▼' },
  splitter: { sprite: 'heavy', size: 49, hp: 2, mark: '◇' }, shield: { sprite: 'heavy', size: 52, hp: 2, mark: '▣' },
  returner: { sprite: 'scout', size: 47, hp: 2, mark: '↶' }, fragment: { sprite: 'scout', size: 28, hp: 1 },
  mid: { sprite: 'mid', size: 107 }, boss: { sprite: 'boss', size: 145 },
};

export const formations = [
  { name: 'V字編隊', types: ['scout', 'diver', 'scout', 'diver', 'scout', 'shield', 'splitter'] },
  { name: '交差編隊', types: ['returner', 'scout', 'diver', 'scout', 'returner', 'splitter', 'shield'] },
  { name: '旋回編隊', types: ['diver', 'shield', 'splitter', 'returner', 'scout', 'shield', 'scout', 'diver'] },
  { name: '両翼編隊', types: ['shield', 'diver', 'returner', 'scout', 'diver', 'shield', 'splitter', 'returner'] },
];

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function makeEnemy(role, properties = {}) {
  const hp = properties.hp ?? roles[role].hp;
  return { role, hp, maxHp: hp, ...properties };
}

export function placeEnemy(enemy, time) {
  const { role, index = 0, formation = 0, count = 7, born = 0, side, fromX, fromY } = enemy;
  const age = Math.max(0, time - born);
  if (role === 'boss') return { x: 175 + Math.sin(age * .86) * 62, y: 105 + Math.sin(age * 1.66) * 21 };
  if (role === 'mid') {
    return index ? { x: 175 + Math.sin(age * 1.2) * 74, y: 111 + Math.sin(age * 2.4) * 33 }
      : { x: 175 + Math.sin(age * .92) * 70, y: 112 + Math.sin(age * .9) * 12 };
  }
  if (role === 'fragment') return { x: clamp(fromX + side * (15 + 37 * age), 16, 334), y: fromY + 27 * age };

  const row = index < 5 ? 0 : 1;
  const column = index % 5;
  const wing = index % 2 ? 1 : -1;
  let x;
  let y;
  if (side && role === 'scout') {
    x = 175 + side * 102 + Math.sin(age * 2) * 20;
    y = 82 + Math.sin(age * 1.7) * 16;
  } else if (formation === 2) {
    const angle = index * 2 * Math.PI / count + age * .73;
    x = 175 + Math.cos(angle) * 109;
    y = 108 + Math.sin(angle) * 57;
  } else if (formation === 3) {
    x = 175 + wing * (35 + Math.floor(index / 2) * 32 + Math.sin(age * 1.9) * 18);
    y = 68 + Math.floor(index / 2) * 31 + Math.sin(age * 2.3 + wing) * 12;
  } else {
    x = (row ? 104 : 61) + column * (row ? 63 : 57) + Math.sin(age * (formation ? 1.9 : 1.2)) * (row ? -31 : 31);
    y = (row ? 144 : 73) + (formation ? Math.sin(age * 2.3 + column) * 17 : (2 - Math.abs(column - 2)) * 15);
  }
  if (role === 'diver') {
    const dive = Math.max(0, Math.sin((age - 1.35 - index * .36) * 1.8));
    x += wing * dive * 25;
    y += dive * dive * 102 * Math.min(1, age / 2.3);
  }
  // Enter from alternating sides. A short delay keeps the incoming silhouettes apart.
  const entry = clamp((age - .035 * index) / .65, 0, 1);
  const smooth = 1 - (1 - entry) ** 3;
  x = (wing === -1 ? -30 : fieldWidth + 30) * (1 - smooth) + clamp(x, 27, 323) * smooth;
  return { x, y };
}

export function shieldClosed(enemy, age) {
  return enemy.role === 'shield' && (age + enemy.index * .41) % 2.5 < 1.35;
}

export function bossPattern(hp, maxHp) {
  if (hp * 3 > maxHp * 2) return 'spread';
  if (hp * 3 > maxHp) return 'wave';
  return 'laser';
}
