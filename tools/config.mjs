import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { games, themes, enemyPacks } from '../src/catalog.js';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const work = path.join(root, 'work');
export const maxStages = 8;

export function isInside(parent, child) {
  const relative = path.relative(parent, child);
  return relative !== '' && relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

export async function localWorkPath(value) {
  const actualWork = await realpath(work);
  if (!isInside(root, actualWork)) throw new Error('work/ はキットの中に置いてください。');
  const candidate = await realpath(path.resolve(value));
  if (!isInside(actualWork, candidate)) throw new Error('対象ファイルは work/ の中に置いてください。');
  return candidate;
}

function object(value, field) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${field} はオブジェクトで指定してください。`);
  return value;
}

function allowed(value, field, fields) {
  const unknown = Object.keys(value).find(key => !fields.includes(key));
  if (unknown) throw new Error(`${field} に未対応の項目があります。${unknown}`);
}

function string(value, field) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${field} は空でない文字列で指定してください。`);
  return value.trim();
}

function number(value, field, min, max, integer = true) {
  if (!Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
    throw new Error(`${field} は ${min}〜${max} の${integer ? '整数' : '数値'}で指定してください。`);
  }
  return value;
}

function pick(value, field, options) {
  if (typeof value !== 'string' || !Object.hasOwn(options, value)) throw new Error(`${field} は ${Object.keys(options).join(', ')} から選んでください。`);
  return value;
}

function parseBlocks(value) {
  allowed(value, 'settings', ['lines', 'speedMs', 'speedupMs', 'revealFrom']);
  return {
    lines: number(value.lines ?? 10, 'lines', 1, 40),
    speedMs: number(value.speedMs ?? 850, 'speedMs', 200, 2500),
    speedupMs: number(value.speedupMs ?? 35, 'speedupMs', 0, 100),
    revealFrom: pick(value.revealFrom ?? 'bottom', 'revealFrom', { top: true, bottom: true }),
  };
}

function parseTerritory(value) {
  allowed(value, 'settings', ['targetPercent', 'lives', 'hazards', 'hazardSpeed', 'mask']);
  if (!Array.isArray(value.mask) || value.mask.length < 3 || value.mask.length > 64) {
    throw new Error('陣取りには settings.mask のポリゴン（3〜64頂点）が必要です。');
  }
  const mask = value.mask.map(point => {
    if (!Array.isArray(point) || point.length !== 2) throw new Error('mask の各頂点は [x, y] で指定してください。');
    return point.map(axis => number(axis, 'mask 座標', 0, 1, false));
  });
  return {
    targetPercent: number(value.targetPercent ?? 70, 'targetPercent', 1, 100),
    lives: number(value.lives ?? 3, 'lives', 1, 10),
    hazards: number(value.hazards ?? 2, 'hazards', 1, 5),
    hazardSpeed: number(value.hazardSpeed ?? 3.2, 'hazardSpeed', 0.5, 12, false),
    mask,
  };
}

function parseShooter(value) {
  allowed(value, 'settings', ['lives', 'waveSeconds', 'midBossHp', 'bossHp', 'bulletSpeed', 'autoFire']);
  if (value.autoFire !== undefined && typeof value.autoFire !== 'boolean') throw new Error('autoFire は true または false です。');
  return {
    lives: number(value.lives ?? 5, 'lives', 1, 20),
    waveSeconds: number(value.waveSeconds ?? 24, 'waveSeconds', 5, 90),
    midBossHp: number(value.midBossHp ?? 20, 'midBossHp', 1, 160),
    bossHp: number(value.bossHp ?? 42, 'bossHp', 1, 240),
    bulletSpeed: number(value.bulletSpeed ?? 112, 'bulletSpeed', 45, 280),
    autoFire: value.autoFire ?? true,
  };
}

function parseQuiz(value) {
  allowed(value, 'settings', ['questions', 'count', 'rate', 'minimumCorrect']);
  if (!Array.isArray(value.questions) || !value.questions.length) throw new Error('クイズには questions が1問以上必要です。');
  const questions = value.questions.map((entry, index) => {
    const label = `questions[${index}]`;
    object(entry, label);
    allowed(entry, label, ['text', 'choices', 'answer']);
    if (!Array.isArray(entry.choices) || entry.choices.length < 2 || entry.choices.length > 4) {
      throw new Error(`${label}.choices は選択肢を2〜4個指定してください。`);
    }
    return {
      text: string(entry.text, `${label}.text`),
      choices: entry.choices.map(choice => string(choice, `${label}.choices`)),
      answer: number(entry.answer, `${label}.answer`, 0, entry.choices.length - 1),
    };
  });
  const count = number(value.count ?? Math.min(5, questions.length), 'count', 1, questions.length);
  if (value.rate !== undefined && value.minimumCorrect !== undefined) throw new Error('rate と minimumCorrect はどちらか一方を指定してください。');
  const goal = value.minimumCorrect !== undefined
    ? { minimumCorrect: number(value.minimumCorrect, 'minimumCorrect', 1, count) }
    : { rate: number(value.rate ?? 60, 'rate', 0, 99.999, false) };
  return { questions, count, ...goal };
}

function parseBreaker(value) {
  allowed(value, 'settings', ['targetPercent', 'lives', 'ballSpeed', 'toughRows', 'paddleWidth']);
  return {
    targetPercent: number(value.targetPercent ?? 80, 'targetPercent', 10, 100),
    lives: number(value.lives ?? 3, 'lives', 1, 9),
    ballSpeed: number(value.ballSpeed ?? 250, 'ballSpeed', 120, 480),
    toughRows: number(value.toughRows ?? 2, 'toughRows', 0, 8),
    paddleWidth: number(value.paddleWidth ?? 78, 'paddleWidth', 40, 160),
  };
}

function link(value, field) {
  const text = string(value, field);
  const parsed = URL.canParse(text) ? new URL(text) : null;
  if (!parsed || !['http:', 'https:'].includes(parsed.protocol)) throw new Error(`${field} は http:// または https:// で始まるURLで指定してください。`);
  return parsed.href;
}

function parseAuthor(value) {
  if (typeof value === 'string') return { name: string(value, 'author') };
  allowed(object(value, 'author'), 'author', ['name', 'url']);
  return { name: string(value.name, 'author.name'), ...(value.url !== undefined && { url: link(value.url, 'author.url') }) };
}

function parseConsent(value = {}) {
  const raw = typeof value === 'string' ? { text: value } : object(value, 'consent');
  allowed(raw, 'consent', ['text', 'button']);
  return { text: string(raw.text ?? 'ようこそ！', 'consent.text'), button: string(raw.button ?? '同意してはじめる', 'consent.button') };
}

function flag(value, field, fallback) {
  if (value !== undefined && typeof value !== 'boolean') throw new Error(`${field} は true または false です。`);
  return value ?? fallback;
}

function parseLinks(value) {
  if (!Array.isArray(value) || value.length > 4) throw new Error('links は4件までの配列で指定してください。');
  return value.map((entry, index) => {
    const label = `links[${index}]`;
    allowed(object(entry, label), label, ['label', 'url']);
    return { label: string(entry.label, `${label}.label`), url: link(entry.url, `${label}.url`) };
  });
}

const parsers = { blocks: parseBlocks, territory: parseTerritory, shooter: parseShooter, quiz: parseQuiz, breaker: parseBreaker };

export async function readConfig(filename) {
  const source = await localWorkPath(filename);
  const directory = path.dirname(source);
  await localWorkPath(directory);
  const raw = object(JSON.parse((await readFile(source, 'utf8')).replace(/^\uFEFF/, '')), '設定');
  allowed(raw, '設定', ['game', 'title', 'theme', 'enemyPack', 'images', 'settings', 'credits', 'author', 'links', 'shareText', 'url', 'sound', 'consent', 'allowSave', 'linkPreview']);
  const game = pick(raw.game, 'game', games);
  const theme = pick(raw.theme ?? 'tide', 'theme', themes);
  const enemyPack = pick(raw.enemyPack ?? theme, 'enemyPack', enemyPacks);
  const images = object(raw.images, 'images');
  allowed(images, 'images', ['base', 'reward', 'rewards']);
  if ((images.reward === undefined) === (images.rewards === undefined)) throw new Error('images には reward（1枚）か rewards（段階順の配列）のどちらか一方を指定してください。');
  const rewards = images.rewards ?? [images.reward];
  if (!Array.isArray(rewards) || !rewards.length || rewards.length > maxStages) throw new Error(`images.rewards は1〜${maxStages}枚の配列で指定してください。`);
  const resolve = (value, field) => path.resolve(directory, string(value, field));
  return {
    directory,
    imagePaths: { base: resolve(images.base, 'images.base'), rewards: rewards.map((value, index) => resolve(value, `images.rewards[${index}]`)) },
    linkPreview: flag(raw.linkPreview, 'linkPreview', true),
    config: {
      game,
      theme,
      enemyPack,
      title: string(raw.title ?? games[game].name, 'title'),
      settings: parsers[game](object(raw.settings ?? {}, 'settings')),
      ...(raw.author !== undefined && { author: parseAuthor(raw.author) }),
      ...(raw.links !== undefined && { links: parseLinks(raw.links) }),
      ...(raw.shareText !== undefined && { shareText: string(raw.shareText, 'shareText') }),
      ...(flag(raw.sound, 'sound', true) === false && { sound: false }),
      consent: parseConsent(raw.consent),
      allowSave: flag(raw.allowSave, 'allowSave', false),
      stages: rewards.length,
    },
    publicUrl: raw.url === undefined ? null : link(raw.url, 'url').replace(/\/*$/, '/'),
    credits: raw.credits === undefined ? null : string(raw.credits, 'credits'),
  };
}
