import { createHash, randomBytes } from 'node:crypto';
import { copyFile, lstat, mkdir, mkdtemp, open, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { Uint8ArrayReader, Uint8ArrayWriter, ZipWriter } from '@zip.js/zip.js';
import { isInside, localWorkPath, rawStages, readConfig, root } from './config.mjs';
import { games, jigsawColumns, jigsawRows, themes, tileColumns, tileRows, puzzleGames, rotationGrid } from '../src/catalog.js';
import { boardDimensions, makeBoard } from '../src/territory-model.js';
import { writeDownloads } from './download.mjs';

const zipDir = path.join(root, 'node_modules', '@zip.js', 'zip.js');
const common = ['style.css', 'app.js', 'game-ui.js', 'vault.js', 'catalog.js', 'ui.js', 'sound.js', 'round-rules.js'];
const input = file => sharp(file, { limitInputPixels: 30_000_000 });
const tileGrid = [tileColumns, tileRows];
const rewardGrids = { territory: tileGrid, shooter: tileGrid, breaker: tileGrid, jigsaw: [jigsawColumns, jigsawRows] };
for (const game of puzzleGames) rewardGrids[game] = game === 'jewel-pop' ? tileGrid : [4, 6];

// Sizes every stage of one game. A stage with its own base takes its size from that image;
// a stage without one starts from the previous reward and keeps that stage's size.
async function normalize(stages, label = '', [columns, rows] = tileGrid) {
  const warnings = [];
  const result = [];
  for (const [index, stage] of stages.entries()) {
    const previous = result[index - 1];
    let size;
    let reference;
    let base = null;
    if (stage.base) {
      const source = input(stage.base);
      const { width, height } = (await source.metadata()).autoOrient;
      const scale = Math.min(1, 1200 / Math.max(width, height));
      if (Math.min(width, height) * scale < 96) throw new Error(`${label}画像は縦横とも96ピクセル以上が必要です。極端に細長い画像は切り抜いてください。`);
      size = { width: Math.round(width * scale / columns) * columns, height: Math.round(height * scale / rows) * rows };
      reference = { width, height, name: '基本画像' };
      base = await encode(source, size);
    } else {
      size = { width: previous.width, height: previous.height };
      reference = { ...size, name: '前の段階の画像' };
    }
    const rewardSource = input(stage.reward);
    const rewardSize = (await rewardSource.metadata()).autoOrient;
    if (Math.abs(rewardSize.width * reference.height / (rewardSize.height * reference.width) - 1) > .02) {
      warnings.push(`${label}${index + 1}枚目の報酬画像の縦横比（${rewardSize.width}×${rewardSize.height}）が${reference.name}（${reference.width}×${reference.height}）と違うため、中央を基準に切り抜きました。構図がずれていないか確認してください。`);
    }
    const reward = await encode(rewardSource, size);
    result.push({ ...size, base, reward, start: base ?? previous.reward });
  }
  return { stages: result, warnings };
}

function encode(source, size) {
  return source.autoOrient().resize({ ...size, fit: 'cover', position: 'centre' }).webp({ quality: 88 }).toBuffer();
}

const escapeHtml = value => value.replace(/[&<>"']/g, character => `&#${character.charCodeAt(0)};`);

// Link previews and home-screen icons are cut from a base image, centred on its most eye-catching area.
// `folder` is '' for the page at the top of the distribution and '<id>/' for a game's own page.
async function writePage(directory, { folder, game, title, description, theme, baseColor, image, publicUrl, linkPreview }) {
  const crop = (width, height) => sharp(image).resize({ width, height, fit: 'cover', position: sharp.strategy.attention });
  const up = folder ? '../' : './';
  const pageUrl = publicUrl && `${publicUrl}${folder}`;
  const values = {
    game,
    theme,
    baseColorAttributes: baseColor ? ` data-custom-color style="--base-color: ${baseColor}"` : '',
    colorScheme: theme === 'ribbon' ? 'dark' : 'light',
    title: escapeHtml(title),
    description: escapeHtml(description),
    themeColor: baseColor ?? themes[theme].color,
    headAssets: `<link rel="stylesheet" href="${up}style.css">\n  <script defer src="${up}zip.min.js"></script>\n  <script type="module" src="${up}app.js"></script>`,
    bodyAssets: '',
    // A game whose image should stay behind the consent screen is built without preview images.
    preview: [
      ...(pageUrl ? [`<meta property="og:url" content="${escapeHtml(pageUrl)}">`] : []),
      ...(linkPreview ? [
        `<meta property="og:image" content="${escapeHtml(`${pageUrl ?? './'}card.jpg`)}">`,
        '<meta name="twitter:card" content="summary_large_image">',
        `<link rel="icon" href="${up}icon.png">`,
        `<link rel="apple-touch-icon" href="${up}icon.png">`,
      ] : ['<link rel="icon" href="data:,">']),
    ].join('\n  '),
  };
  const template = await readFile(path.join(root, 'src', 'index.html'), 'utf8');
  const target = path.join(directory, folder);
  await mkdir(target, { recursive: true });
  await Promise.all([
    writeFile(path.join(target, 'index.html'), template.replace(/\{\{(\w+)\}\}/g, (_, key) => values[key])),
    ...(linkPreview ? [
      crop(1200, 630).jpeg({ quality: 84 }).toFile(path.join(target, 'card.jpg')),
      ...(folder ? [] : [crop(192, 192).png().toFile(path.join(target, 'icon.png'))]),
    ] : []),
  ]);
}

function partition(game, settings, { width, height }) {
  if (game === 'blocks') {
    const { lines, revealFrom } = settings;
    return Array.from({ length: lines }, (_, index) => {
      const row = revealFrom === 'bottom' ? lines - 1 - index : index;
      const top = Math.floor(row * height / lines);
      return { left: 0, top, width, height: Math.floor((row + 1) * height / lines) - top };
    });
  }
  if (rewardGrids[game]) {
    const [columns, rows] = game === 'rotate-tiles' ? rotationGrid(settings.level) : rewardGrids[game];
    return Array.from({ length: columns * rows }, (_, index) => {
      const x = index % columns, y = Math.floor(index / columns);
      const left = Math.round(x * width / columns), top = Math.round(y * height / rows);
      return { left, top, width: Math.round((x + 1) * width / columns) - left, height: Math.round((y + 1) * height / rows) - top };
    });
  }
  return [];
}

// `stages` lists every stage of every game as { prefix, reward, regions }. Each whole reward and each of its
// bands or tiles goes into its own encrypted ZIP, named '<prefix>-full' and '<prefix>-part-<n>'.
async function writeRewards(directory, stages, offline) {
  const seals = [];
  await mkdir(path.join(directory, 'rewards'));
  const archives = stages.flatMap(({ prefix, reward, regions }) => [
    { id: `${prefix}-full`, reward, region: null },
    ...regions.map((region, index) => ({ id: `${prefix}-part-${index}`, reward, region })),
  ]);
  for (const { id, reward, region } of archives) {
    const bytes = region ? await sharp(reward).extract(region).webp({ quality: 86 }).toBuffer() : reward;
    const password = randomBytes(18).toString('base64url');
    const pieces = password.match(/.{8}/g);
    const writer = new ZipWriter(new Uint8ArrayWriter(), { useWebWorkers: false });
    await writer.add('illustration.webp', new Uint8ArrayReader(bytes), { password, encryptionStrength: 3, level: 0 });
    await writeFile(path.join(directory, 'rewards', `${id}.zip`), await writer.close());
    seals.push({ id, pieces });
  }
  const dictionaries = [];
  for (let part = 0; part < 3; part++) {
    const entries = [];
    for (const { id, pieces } of seals) {
      const slot = (part + id.length) % 3;
      const values = Array.from({ length: 3 }, () => randomBytes(6).toString('base64url'));
      values[slot] = pieces[part];
      entries.push([id, values]);
    }
    const dictionary = Object.fromEntries(entries);
    dictionaries.push(dictionary);
    if (!offline) await writeFile(path.join(directory, `seal-${part}.js`), `export default ${JSON.stringify(dictionary)};\n`);
  }
  return dictionaries;
}

async function exists(filename) {
  try { return await lstat(filename); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}

// Windows briefly refuses to move a folder while a scanner or indexer still holds one of its new files.
async function move(from, to) {
  for (let attempt = 0; ; attempt++) {
    try { return await rename(from, to); }
    catch (error) {
      if (attempt >= 32 || !['EPERM', 'EBUSY', 'EACCES'].includes(error.code)) throw error;
      await new Promise(resolve => setTimeout(resolve, Math.min(1000, 60 * (attempt + 1))));
    }
  }
}

// The distribution's random ID separates its cookies from other games opened on the same local address.
// A rebuild keeps the ID of the build it replaces, so players keep their progress.
async function distributionId(output) {
  const previous = await readFile(path.join(output, 'game.json'), 'utf8').then(JSON.parse).catch(() => null);
  return /^[0-9a-f]{12}$/.test(previous?.id ?? '') ? previous.id : randomBytes(6).toString('hex');
}

export async function build(filename, { warn = () => {}, offline = false } = {}) {
  const { directory, config, imagePaths, credits, publicUrl, linkPreview } = await readConfig(filename);
  const distributionVersion = (await readFile(path.join(root, 'distribution-version.txt'), 'utf8')).trim();
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(distributionVersion)) {
    throw new Error('distribution-version.txt に m.n.p 形式のバージョン番号を記載してください。');
  }
  const outputName = offline ? 'download' : 'dist';
  const output = path.join(directory, outputName);
  const lockPath = path.join(directory, '.build.lock');
  const lock = await open(lockPath, 'wx').catch(error => {
    if (error.code === 'EEXIST') throw new Error('同じプロジェクトのビルドが進行中です。');
    throw error;
  });
  let staging;
  let backup;
  let completed = false;
  try {
    const current = await exists(output);
    if (current && (!current.isDirectory() || current.isSymbolicLink())) throw new Error(`${outputName} が通常のフォルダではありません。`);
    const id = offline ? createHash('sha256').update(directory).digest('hex').slice(0, 12) : await distributionId(output);
    // Consent is remembered per consent text, so a changed text is asked again.
    const consentKey = createHash('sha256').update(config.consent.text).digest('hex').slice(0, 12);
    staging = await mkdtemp(path.join(directory, '.dist-'));
    await mkdir(path.join(staging, 'images'));
    const sealed = [];
    const pages = [];
    const files = [];
    const manifestGames = [];
    for (const [index, game] of config.games.entries()) {
      const label = config.menu ? `${game.id}: ` : '';
      const images = await normalize(imagePaths[index], label, rewardGrids[game.game]);
      images.warnings.forEach(warn);
      const stages = await Promise.all(game.stages.map(async ({ settings }, number) => {
        const image = images.stages[number];
        if (game.game === 'territory') validateMask(settings, image, config.menu || game.stages.length > 1 ? `${label}ステージ${number + 1}: ` : '');
        const regions = partition(game.game, settings, image);
        const prefix = `${game.id}-s${number + 1}`;
        sealed.push({ prefix, reward: image.reward, regions });
        const base = image.base && `images/${prefix}.webp`;
        if (base) files.push(() => writeFile(path.join(staging, base), image.base));
        // The ordered question bank defines the meaning of each stored answer number.
        const quizBank = game.game === 'quiz' && createHash('sha256').update(JSON.stringify(settings.questions)).digest('hex').slice(0, 16);
        let fixedTiles;
        if (game.game === 'rotate-tiles') {
          // Measure the starting illustration, including an inherited reward on later stages.
          const flat = await Promise.all(regions.map(async region => {
            const sample = await sharp(image.start).extract(region).resize(24, 24, { fit: 'fill' }).png().toBuffer();
            const { channels } = await sharp(sample).stats();
            return channels.slice(0, 3).every(channel => channel.stdev < 6);
          }));
          fixedTiles = regions.map((_, i) => i).filter(i => flat[i]);
        }
        return { width: image.width, height: image.height, ...(base && { base }), regions, settings, ...(fixedTiles && { fixedTiles }), ...(quizBank && { quizBank }) };
      }));
      const first = images.stages[0].base;
      files.push(
        () => sharp(first).resize({ width: 48 }).blur(2.5).webp({ quality: 70 }).toFile(path.join(staging, 'images', `${game.id}-ambient.webp`)),
      );
      if (!offline) files.push(() => sharp(first).resize({ width: 192, height: 192, fit: 'cover', position: sharp.strategy.attention })
        .webp({ quality: 80 }).toFile(path.join(staging, 'images', `${game.id}-thumb.webp`)));
      pages.push({
        folder: config.menu ? `${game.id}/` : '', game: game.id, title: game.title, image: first,
        baseColor: game.baseColor ?? config.baseColor,
        description: `${games[game.game].rules}クリアするとイラストが変わります。`,
      });
      manifestGames.push({ ...game, stages });
    }
    if (config.menu) {
      pages.unshift({
        folder: '', game: '', title: config.title, image: pages[0].image, baseColor: config.baseColor,
        description: `${config.games.map(game => game.title).join('、')}を遊べます。クリアするとイラストが変わります。`,
      });
    }
    const dictionaries = await writeRewards(staging, sealed, offline);
    const manifest = { ...config, id, consentKey, distributionVersion, games: manifestGames };
    const kinds = [...new Set(config.games.map(game => game.game))];
    const usesLaserPieces = kinds.includes('laser-mirror');
    if (usesLaserPieces) files.push(() => copyFile(path.join(root, 'assets', 'laser-pieces.webp'), path.join(staging, 'images', 'laser-pieces.webp')));
    const assetWrites = files.map(write => write());
    const results = await Promise.allSettled(offline ? assetWrites : [
      ...assetWrites,
      ...pages.map(page => writePage(staging, { ...page, theme: config.theme, publicUrl, linkPreview })),
      ...[...common, ...kinds.map(kind => `${kind}.js`), ...(kinds.includes('territory') ? ['territory-model.js'] : []),
        ...(kinds.includes('shooter') ? ['shooter-patterns.js'] : []),
        ...(kinds.some(kind => puzzleGames.includes(kind)) ? ['puzzle-ui.js'] : []),
        ...(kinds.some(kind => kind.startsWith('vowel-')) ? ['vowels.js'] : [])].map(file =>
        copyFile(path.join(root, 'src', file), path.join(staging, file))),
      copyFile(path.join(root, 'LICENSE'), path.join(staging, 'LICENSE')),
      copyFile(path.join(zipDir, 'LICENSE'), path.join(staging, 'zip.js-LICENSE')),
      copyFile(path.join(zipDir, 'dist', 'zip.min.js'), path.join(staging, 'zip.min.js')),
      writeFile(path.join(staging, 'game.json'), JSON.stringify(manifest, null, 2)),
    ]);
    const failed = results.find(result => result.status === 'rejected');
    if (failed) throw failed.reason;
    const packs = [...new Set(config.games.filter(game => games[game.game].usesEnemyPack).map(game => game.enemyPack))];
    for (const pack of packs) {
      await mkdir(path.join(staging, 'enemies', pack), { recursive: true });
      await Promise.all(['scout', 'heavy', 'mid', 'boss'].map(role => copyFile(
        path.join(root, 'assets', 'enemies', pack, `${role}.webp`), path.join(staging, 'enemies', pack, `${role}.webp`),
      )));
    }
    if (!offline && (packs.length || usesLaserPieces)) await copyFile(path.join(root, 'assets', 'NOTICE.md'), path.join(staging, 'ASSETS.md'));
    if (!offline && credits) await writeFile(path.join(staging, 'CREDITS.txt'), `${credits}\n`);
    const finished = offline ? await writeDownloads(staging, manifest, dictionaries, credits) : staging;
    // The previous build stays beside the new files until the new directory is in place.
    if (current) {
      const previous = `${staging}-old`;
      await move(output, previous);
      backup = previous;
    }
    await move(finished, output);
    completed = true;
    return output;
  } finally {
    try {
      if (backup && !completed) await move(backup, output);
      for (const generated of [staging, completed ? backup : null]) {
        if (generated && isInside(directory, generated) && path.dirname(generated) === directory) {
          await rm(generated, { force: true, recursive: true, maxRetries: 4 });
        }
      }
    } finally {
      await lock.close();
      await rm(lockPath, { force: true });
    }
  }
}

function validateMask(settings, { width, height }, label = '') {
  const { columns, rows } = boardDimensions(width, height);
  const board = makeBoard(columns, rows, settings.mask);
  if (!board.targetCells) throw new Error(`${label}キャラクターの範囲に有効なマスがありません。`);
  return board;
}

// Picks the territory stages a mask command works on. `game` is a game ID and `stage` counts from 1.
function chooseTerritory(stages, { game, stage } = {}) {
  const territory = stages.filter(entry => entry.game === 'territory');
  if (!territory.length) throw new Error('マスクを設定できるのは陣取りです。');
  const chosen = territory.filter(entry => (game === undefined || entry.id === game) && (stage === undefined || entry.stage === stage - 1));
  if (!chosen.length) throw new Error('--game と --stage に合う陣取りのステージがありません。');
  return { chosen, alone: territory.length === 1 };
}

// Drafts the territory polygon from a cut-out's transparency, or from where a stage's base and reward differ.
export async function autoMask(filename, cutout, target) {
  const source = await localWorkPath(filename);
  const raw = JSON.parse((await readFile(source, 'utf8')).replace(/^﻿/, ''));
  const directory = path.dirname(source);
  // Stages written with `images` share one mask, so only the first of them is drafted.
  const chosen = chooseTerritory(rawStages(raw), target).chosen.filter((entry, index, all) => all.findIndex(other => other.holder === entry.holder) === index);
  if (cutout && chosen.length > 1) throw new Error('切り抜き画像を使うときは、--game と --stage で対象のステージを1つ指定してください。');
  for (const entry of chosen) {
    if (typeof entry.base !== 'string' || (!cutout && typeof entry.reward !== 'string')) throw new Error('基本画像と報酬画像を指定してください。');
    const mask = await draftMask(path.resolve(directory, entry.base), cutout ?? path.resolve(directory, entry.reward), Boolean(cutout));
    entry.holder.settings = { ...entry.holder.settings, mask };
  }
  await writeFile(source, `${JSON.stringify(raw, null, 2)}\n`);
  return maskPreview(filename, target);
}

async function draftMask(baseFile, otherFile, cutout) {
  const base = input(baseFile).autoOrient();
  const { width: fullWidth, height: fullHeight } = (await base.metadata()).autoOrient;
  const width = 96;
  const height = Math.max(8, Math.round(width * fullHeight / fullWidth));
  const pixels = image => image.resize({ width, height, fit: 'cover' }).ensureAlpha().raw().toBuffer();
  const first = await pixels(cutout ? input(otherFile).autoOrient() : base);
  const second = cutout ? null : await pixels(input(otherFile).autoOrient());
  const marked = (x, y) => {
    const offset = (y * width + x) * 4;
    if (cutout) return first[offset + 3] > 40;
    return Math.max(...[0, 1, 2].map(channel => Math.abs(first[offset + channel] - second[offset + channel]))) > 36;
  };
  const bands = Math.min(20, height);
  const sides = [];
  let total = 0;
  for (let band = 0; band < bands; band++) {
    const top = Math.floor(band * height / bands);
    const bottom = Math.floor((band + 1) * height / bands);
    const columns = [];
    for (let y = top; y < bottom; y++) for (let x = 0; x < width; x++) if (marked(x, y)) columns.push(x);
    total += columns.length;
    if (columns.length < Math.max(2, (bottom - top) * width * .02)) continue;
    columns.sort((a, b) => a - b);
    // Trimming the outermost few percent keeps stray pixels from stretching the outline.
    sides.push({ top, bottom, left: columns[Math.floor(columns.length * .03)], right: columns[Math.ceil(columns.length * .97) - 1] + 1 });
  }
  if (cutout && total >= width * height * .98) throw new Error('切り抜き画像に透明な部分がありません。背景を透過したPNGかWebPを指定してください。');
  if (sides.length < 2) throw new Error(cutout ? '切り抜き画像からキャラクターの範囲を見つけられませんでした。' : '基本画像と報酬画像の違いが小さく、範囲を作れませんでした。背景を透過した切り抜き画像を指定してください。');
  const point = (x, y) => [x / width, y / height].map(value => Math.round(1000 * Math.min(1, Math.max(0, value))) / 1000);
  const middle = ({ top, bottom }, index) => index === 0 ? top : index === sides.length - 1 ? bottom : (top + bottom) / 2;
  return [
    ...sides.map((side, index) => point(side.left, middle(side, index))),
    ...sides.map((side, index) => point(side.right, middle(side, index))).reverse(),
  ];
}

// Draws each chosen territory stage's mask over the picture that stage starts from.
export async function maskPreview(filename, target) {
  const { directory, config, imagePaths } = await readConfig(filename);
  const all = config.games.flatMap((game, index) => game.stages.map((stage, number) => ({ id: game.id, game: game.game, stage: number, index, settings: stage.settings })));
  const { chosen, alone } = chooseTerritory(all, target);
  const normalized = new Map();
  const outputs = [];
  for (const entry of chosen) {
    if (!normalized.has(entry.index)) normalized.set(entry.index, (await normalize(imagePaths[entry.index])).stages);
    const image = normalized.get(entry.index)[entry.stage];
    const board = validateMask(entry.settings, image);
    const width = image.width / board.width;
    const height = image.height / board.height;
    const cells = [];
    for (let index = 0; index < board.target.length; index++) {
      if (!board.target[index]) continue;
      cells.push(`<rect x="${index % board.width * width}" y="${Math.floor(index / board.width) * height}" width="${width}" height="${height}" />`);
    }
    const points = entry.settings.mask.map(([x, y]) => `${x * image.width},${y * image.height}`).join(' ');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${image.width}" height="${image.height}"><g fill="#44e4eb" fill-opacity=".32" stroke="#324d71" stroke-opacity=".45">${cells.join('')}</g><polygon points="${points}" fill="none" stroke="#fff" stroke-width="4"/></svg>`;
    const output = path.join(directory, alone ? 'mask-preview.png' : `mask-preview-${entry.id}-${entry.stage + 1}.png`);
    if ((await exists(output))?.isSymbolicLink()) throw new Error('マスクの出力先にリンクが設定されています。');
    await sharp(image.start).composite([{ input: Buffer.from(svg) }]).png().toFile(output);
    outputs.push(output);
  }
  return outputs;
}
