import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { games, themes, enemyPacks, tileCount, puzzleGames } from '../src/catalog.js';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const work = path.join(root, 'work');
export const maxStages = 10;
export const maxGames = 20;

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

function highlights(value = []) {
  if (!Array.isArray(value) || value.length > tileCount) throw new Error('highlightTiles はタイル番号の配列です。');
  return [...new Set(value.map(index => number(index, 'highlightTiles', 0, tileCount - 1)))];
}

function parseShooter(value) {
  allowed(value, 'settings', ['lives', 'waveSeconds', 'midBossHp', 'bossHp', 'bulletSpeed', 'autoFire', 'highlightTiles']);
  if (value.autoFire !== undefined && typeof value.autoFire !== 'boolean') throw new Error('autoFire は true または false です。');
  return {
    lives: number(value.lives ?? 5, 'lives', 1, 20),
    waveSeconds: number(value.waveSeconds ?? 24, 'waveSeconds', 5, 90),
    midBossHp: number(value.midBossHp ?? 20, 'midBossHp', 1, 160),
    bossHp: number(value.bossHp ?? 42, 'bossHp', 1, 240),
    bulletSpeed: number(value.bulletSpeed ?? 112, 'bulletSpeed', 45, 280),
    autoFire: value.autoFire ?? true,
    highlightTiles: highlights(value.highlightTiles),
  };
}

function parseQuestions(value, field) {
  if (!Array.isArray(value) || !value.length) throw new Error(`${field} には1問以上必要です。`);
  return value.map((entry, index) => {
    const label = `${field}[${index}]`;
    object(entry, label);
    allowed(entry, label, ['text', 'choices', 'answer', 'imageRegion']);
    if (!Array.isArray(entry.choices) || entry.choices.length < 2 || entry.choices.length > 4) {
      throw new Error(`${label}.choices は選択肢を2〜4個指定してください。`);
    }
    let region;
    if (entry.imageRegion !== undefined) {
      if (!Array.isArray(entry.imageRegion) || entry.imageRegion.length !== 4) throw new Error(`${label}.imageRegion は [x, y, 幅, 高さ] で指定してください。`);
      region = entry.imageRegion.map(coordinate => number(coordinate, `${label}.imageRegion`, 0, 1, false));
      if (!region[2] || !region[3]) throw new Error(`${label}.imageRegion の幅と高さには0より大きい値が必要です。`);
      if (region[0] + region[2] > 1 + Number.EPSILON || region[1] + region[3] > 1 + Number.EPSILON) {
        throw new Error(`${label}.imageRegion が画像の外にはみ出しています。`);
      }
    }
    return {
      text: string(entry.text, `${label}.text`),
      choices: entry.choices.map(choice => string(choice, `${label}.choices`)),
      answer: number(entry.answer, `${label}.answer`, 0, entry.choices.length - 1),
      ...(region && { imageRegion: region }),
    };
  });
}

function parseQuiz(value, questionSets) {
  allowed(value, 'settings', ['questions', 'questionSet', 'count', 'rate', 'minimumCorrect']);
  let questions;
  if (value.questionSet !== undefined) {
    const id = string(value.questionSet, 'questionSet');
    questions = questionSets.get(id);
    if (!questions) throw new Error(`questionSet「${id}」が questionSets にありません。`);
  } else {
    questions = parseQuestions(value.questions, 'questions');
  }
  const count = number(value.count ?? Math.min(5, questions.length), 'count', 1, questions.length);
  if (value.rate !== undefined && value.minimumCorrect !== undefined) throw new Error('rate と minimumCorrect はどちらか一方を指定してください。');
  const goal = value.minimumCorrect !== undefined
    ? { minimumCorrect: number(value.minimumCorrect, 'minimumCorrect', 1, count) }
    : { rate: number(value.rate ?? 60, 'rate', 0, 99.999, false) };
  return { questions, count, ...goal };
}

function quizSettings(shared, stage) {
  if (stage.questions !== undefined && stage.questionSet !== undefined) {
    throw new Error('questions と questionSet はどちらか一方を指定してください。');
  }
  const settings = { ...shared, ...stage };
  if (stage.questions !== undefined) delete settings.questionSet;
  if (stage.questionSet !== undefined) delete settings.questions;
  return settings;
}

function parseBreaker(value) {
  allowed(value, 'settings', ['targetPercent', 'lives', 'ballSpeed', 'toughRows', 'paddleWidth', 'paddleSide', 'highlightTiles']);
  return {
    targetPercent: number(value.targetPercent ?? 80, 'targetPercent', 10, 100),
    lives: number(value.lives ?? 3, 'lives', 1, 9),
    ballSpeed: number(value.ballSpeed ?? 250, 'ballSpeed', 120, 480),
    toughRows: number(value.toughRows ?? 2, 'toughRows', 0, 8),
    paddleWidth: number(value.paddleWidth ?? 78, 'paddleWidth', 40, 160),
    paddleSide: pick(value.paddleSide ?? 'bottom', 'paddleSide', { bottom: true, top: true }),
    highlightTiles: highlights(value.highlightTiles),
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

function parseBaseColor(value, field) {
  if (typeof value !== 'string' || !/^#[\da-f]{6}$/i.test(value)) throw new Error(`${field} は #RRGGBB 形式で指定してください。`);
  return value;
}

function parseAnnouncements(value) {
  if (!Array.isArray(value)) throw new Error('announcements は配列で指定してください。');
  const segmenter = new Intl.Segmenter('ja', { granularity: 'grapheme' });
  return value.map((entry, index) => {
    const label = `announcements[${index}]`;
    allowed(object(entry, label), label, ['title', 'date', 'text']);
    const title = string(entry.title, `${label}.title`);
    if ([...segmenter.segment(title)].length > 32) throw new Error(`${label}.title は32文字以内にしてください。`);
    const date = string(entry.date, `${label}.date`);
    const timestamp = Date.parse(date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== date) {
      throw new Error(`${label}.date は実在する日付を YYYY-MM-DD 形式で指定してください。`);
    }
    return { title, date, text: string(entry.text, `${label}.text`) };
  }).sort((first, second) => second.date.localeCompare(first.date));
}

function parseJigsaw(value) {
  allowed(value, 'settings', []);
  return {};
}

const parsers = { blocks: parseBlocks, territory: parseTerritory, shooter: parseShooter, quiz: parseQuiz, breaker: parseBreaker, jigsaw: parseJigsaw };
for (const kind of puzzleGames) parsers[kind] = value => {
  const vowel = kind.startsWith('vowel-');
  const english = kind === 'vowel-en';
  allowed(value, 'settings', ['level', ...(vowel ? ['rounds', 'timeLimitSec', 'lives'] : []), ...(english ? ['defaultOrder'] : [])]);
  const settings = { level: number(value.level ?? 1, 'level', 1, 3) };
  if (vowel) {
    settings.rounds = number(value.rounds ?? 3, 'rounds', 1, 12);
    const seconds = number(value.timeLimitSec ?? (english ? 10 : 7), 'timeLimitSec', 3, 60);
    settings.timeLimitSec = settings.level === 1 ? seconds : english ? Math.max(15, seconds) : 10;
    settings.lives = number(value.lives ?? 3, 'lives', 1, 9);
  }
  if (english) settings.defaultOrder = pick(value.defaultOrder ?? 'aiueo', 'defaultOrder', { aeiou: true, aiueo: true });
  return settings;
};
const stageSelects = { sequence: true, free: true };
// Folder names the build uses beside the per-game pages.
const reservedIds = ['rewards', 'enemies', 'images'];
const menuPositions = { top: true, bottom: true };
const sharedFields = ['title', 'theme', 'baseColor', 'enemyPack', 'credits', 'author', 'links', 'illustrationCopyright', 'shareText', 'url', 'sound', 'consent', 'allowSave', 'linkPreview', 'showGallery', 'galleryPosition', 'showProgressBadges', 'announcements', 'announcementPosition'];
const gameFields = ['game', 'title', 'baseColor', 'enemyPack', 'images', 'stages', 'stageSelect', 'settings', 'illustrationCopyright', 'shareText', 'questionSets'];

// One entry per stage of the raw JSON: where its images are and which object holds its own settings.
// `images` is the short form for one picture that changes step by step; its stages share the game's settings.
export function rawStages(raw) {
  const entries = raw?.game !== undefined ? [raw] : Array.isArray(raw?.games) ? raw.games : [];
  return entries.flatMap(entry => {
    const id = entry === raw ? entry.game : entry?.id ?? entry?.game;
    if (entry?.images) {
      const rewards = entry.images.rewards ?? [entry.images.reward];
      if (!Array.isArray(rewards)) return [];
      return rewards.map((reward, stage) => ({ id, game: entry.game, stage, holder: entry, base: stage ? rewards[stage - 1] : entry.images.base, reward }));
    }
    if (!Array.isArray(entry?.stages)) return [];
    return entry.stages.map((item, stage, all) => ({ id, game: entry.game, stage, holder: item, base: item?.base ?? all[stage - 1]?.reward, reward: item?.reward }));
  });
}

function parseStages(raw, where, directory) {
  if ((raw.images === undefined) === (raw.stages === undefined)) {
    throw new Error(`${where}images（1枚の絵が段階的に変わる）か stages（ステージごとの画像）のどちらか一方を指定してください。`);
  }
  const resolve = (value, field) => path.resolve(directory, string(value, `${where}${field}`));
  if (raw.images !== undefined) {
    const images = object(raw.images, `${where}images`);
    allowed(images, `${where}images`, ['base', 'reward', 'rewards']);
    if ((images.reward === undefined) === (images.rewards === undefined)) {
      throw new Error(`${where}images には reward（1枚）か rewards（段階順の配列）のどちらか一方を指定してください。`);
    }
    const rewards = images.rewards ?? [images.reward];
    if (!Array.isArray(rewards) || !rewards.length || rewards.length > maxStages) {
      throw new Error(`${where}images.rewards は1〜${maxStages}枚の配列で指定してください。`);
    }
    return rewards.map((value, index) => ({
      base: index ? null : resolve(images.base, 'images.base'), reward: resolve(value, `images.rewards[${index}]`), settings: {},
    }));
  }
  if (!Array.isArray(raw.stages) || !raw.stages.length || raw.stages.length > maxStages) {
    throw new Error(`${where}stages は1〜${maxStages}件の配列で指定してください。`);
  }
  return raw.stages.map((entry, index) => {
    const label = `${where}stages[${index}]`;
    allowed(object(entry, label), label, ['base', 'reward', 'settings']);
    if (!index && entry.base === undefined) throw new Error(`${label}.base に最初のステージの基本画像を指定してください。`);
    return {
      base: entry.base === undefined ? null : resolve(entry.base, `stages[${index}].base`),
      reward: resolve(entry.reward, `stages[${index}].reward`),
      settings: object(entry.settings ?? {}, `${label}.settings`),
    };
  });
}

function parseGame(raw, where, directory, defaults) {
  const game = pick(raw.game, `${where}game`, games);
  const stages = parseStages(raw, where, directory);
  const stageSelect = pick(raw.stageSelect ?? 'sequence', `${where}stageSelect`, stageSelects);
  // A stage without its own base starts from the previous reward, which only opens after that stage is cleared.
  if (stageSelect === 'free' && stages.some(stage => !stage.base)) {
    throw new Error(`${where}stageSelect が free のときは、stages の全ステージに base を指定してください。`);
  }
  const shared = object(raw.settings ?? {}, `${where}settings`);
  const questionSets = new Map();
  if (raw.questionSets !== undefined) {
    const field = `${where}questionSets`;
    if (game !== 'quiz') throw new Error(`${field} はクイズで使う設定です。`);
    for (const [id, questions] of Object.entries(object(raw.questionSets, field))) {
      if (!id || id.trim() !== id) throw new Error(`${field} の名前は空欄や前後の空白を避けてください。`);
      questionSets.set(id, parseQuestions(questions, `${field}.${id}`));
    }
  }
  if (game === 'quiz' && shared.questions !== undefined && shared.questionSet !== undefined) {
    throw new Error(`${where}settings の questions と questionSet はどちらか一方を指定してください。`);
  }
  const shareText = raw.shareText ?? defaults.shareText;
  const illustrationCopyright = raw.illustrationCopyright === undefined ? defaults.illustrationCopyright
    : string(raw.illustrationCopyright, `${where}illustrationCopyright`);
  return {
    imagePaths: stages.map(({ base, reward }) => ({ base, reward })),
    config: {
      game,
      title: string(raw.title ?? games[game].name, `${where}title`),
      ...(where && raw.baseColor !== undefined && { baseColor: parseBaseColor(raw.baseColor, `${where}baseColor`) }),
      enemyPack: pick(raw.enemyPack ?? defaults.enemyPack, `${where}enemyPack`, enemyPacks),
      ...(illustrationCopyright !== undefined && { illustrationCopyright }),
      ...(shareText !== undefined && { shareText: string(shareText, `${where}shareText`) }),
      stageSelect,
      stages: stages.map((stage, index) => {
        let settings;
        try {
          const merged = game === 'quiz' ? quizSettings(shared, stage.settings) : { ...shared, ...stage.settings };
          const { randomRule, ...options } = merged;
          settings = parsers[game](options, questionSets);
          if (randomRule !== undefined) settings.randomRule = flag(randomRule, 'randomRule');
        } catch (error) {
          throw new Error(where || stages.length > 1 ? `${where}ステージ${index + 1}: ${error.message}` : error.message);
        }
        return { settings };
      }),
    },
  };
}

export async function readConfig(filename) {
  const source = await localWorkPath(filename);
  const directory = path.dirname(source);
  await localWorkPath(directory);
  const raw = object(JSON.parse((await readFile(source, 'utf8')).replace(/^﻿/, '')), '設定');
  if ((raw.game === undefined) === (raw.games === undefined)) {
    throw new Error('game（ゲーム1種類）か games（複数ゲームの配列）のどちらか一方を指定してください。');
  }
  const single = raw.game !== undefined;
  allowed(raw, '設定', single ? [...sharedFields, ...gameFields] : [...sharedFields, 'games']);
  const theme = pick(raw.theme ?? 'tide', 'theme', themes);
  const defaults = {
    enemyPack: pick(raw.enemyPack ?? theme, 'enemyPack', enemyPacks),
    shareText: raw.shareText,
    illustrationCopyright: raw.illustrationCopyright === undefined ? undefined : string(raw.illustrationCopyright, 'illustrationCopyright'),
  };
  let parsed;
  if (single) {
    parsed = [{ id: raw.game, ...parseGame(raw, '', directory, defaults) }];
  } else {
    if (!Array.isArray(raw.games) || !raw.games.length || raw.games.length > maxGames) {
      throw new Error(`games は1〜${maxGames}件の配列で指定してください。`);
    }
    parsed = raw.games.map((entry, index) => {
      const where = `games[${index}].`;
      allowed(object(entry, `games[${index}]`), `games[${index}]`, ['id', ...gameFields]);
      const id = entry.id ?? entry.game;
      if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,23}$/.test(id) || reservedIds.includes(id)) {
        throw new Error(`${where}id は半角の英小文字、数字、ハイフンで24文字以内にしてください（${reservedIds.join('、')} は使えません）。`);
      }
      return { id, ...parseGame(entry, where, directory, defaults) };
    });
    const repeated = parsed.find((entry, index) => parsed.findIndex(other => other.id === entry.id) !== index);
    if (repeated) {
      throw new Error(`games の id「${repeated.id}」が重複しています。同じ種類のゲームを複数入れるときは、それぞれに id を指定してください。`);
    }
  }
  return {
    directory,
    imagePaths: parsed.map(entry => entry.imagePaths),
    linkPreview: flag(raw.linkPreview, 'linkPreview', true),
    config: {
      title: single ? parsed[0].config.title : string(raw.title ?? 'ミニゲーム集', 'title'),
      theme,
      ...(raw.baseColor !== undefined && { baseColor: parseBaseColor(raw.baseColor, 'baseColor') }),
      // A single game opens directly. Several games get a page to choose from and a page each.
      menu: !single,
      ...(flag(raw.showGallery, 'showGallery', false) && { showGallery: true }),
      ...(raw.galleryPosition !== undefined && { galleryPosition: pick(raw.galleryPosition, 'galleryPosition', menuPositions) }),
      ...(flag(raw.showProgressBadges, 'showProgressBadges', false) && { showProgressBadges: true }),
      ...(raw.announcements !== undefined && { announcements: parseAnnouncements(raw.announcements) }),
      ...(raw.announcementPosition !== undefined && { announcementPosition: pick(raw.announcementPosition, 'announcementPosition', menuPositions) }),
      ...(raw.author !== undefined && { author: parseAuthor(raw.author) }),
      ...(raw.links !== undefined && { links: parseLinks(raw.links) }),
      ...(flag(raw.sound, 'sound', true) === false && { sound: false }),
      consent: parseConsent(raw.consent),
      allowSave: flag(raw.allowSave, 'allowSave', false),
      games: parsed.map(entry => ({ id: entry.id, ...entry.config })),
    },
    publicUrl: raw.url === undefined ? null : link(raw.url, 'url').replace(/\/*$/, '/'),
    credits: raw.credits === undefined ? null : string(raw.credits, 'credits'),
  };
}
