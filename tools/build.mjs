import { createHash, randomBytes } from 'node:crypto';
import { copyFile, lstat, mkdir, mkdtemp, open, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { Uint8ArrayReader, Uint8ArrayWriter, ZipWriter } from '@zip.js/zip.js';
import { isInside, localWorkPath, readConfig, root } from './config.mjs';
import { games, themes, tileColumns, tileRows } from '../src/catalog.js';
import { boardDimensions, makeBoard } from '../src/territory-model.js';

const zipDir = path.join(root, 'node_modules', '@zip.js', 'zip.js');
const common = ['style.css', 'app.js', 'vault.js', 'catalog.js', 'ui.js', 'sound.js'];

async function normalize({ base, rewards }) {
  const source = sharp(base, { limitInputPixels: 30_000_000 });
  const { autoOrient } = await source.metadata();
  const { width, height } = autoOrient;
  const scale = Math.min(1, 1200 / Math.max(width, height));
  if (Math.min(width, height) * scale < 96) throw new Error('画像は縦横とも96ピクセル以上が必要です。極端に細長い画像は切り抜いてください。');
  const size = { width: Math.round(width * scale / 6) * 6, height: Math.round(height * scale / 8) * 8 };
  const encode = source => source.autoOrient().resize({ ...size, fit: 'cover', position: 'centre' }).webp({ quality: 88 }).toBuffer();
  const warnings = [];
  const encoded = [];
  for (const [index, reward] of rewards.entries()) {
    const rewardSource = sharp(reward, { limitInputPixels: 30_000_000 });
    const rewardSize = (await rewardSource.metadata()).autoOrient;
    if (Math.abs(rewardSize.width * height / (rewardSize.height * width) - 1) > .02) {
      warnings.push(`${index + 1}枚目の報酬画像の縦横比（${rewardSize.width}×${rewardSize.height}）が基本画像（${width}×${height}）と違うため、中央を基準に切り抜きました。構図がずれていないか確認してください。`);
    }
    encoded.push(await encode(rewardSource));
  }
  return { ...size, warnings, base: await encode(source), rewards: encoded };
}

const escapeHtml = value => value.replace(/[&<>"']/g, character => `&#${character.charCodeAt(0)};`);

// Link previews and home-screen icons are cut from the base image, centred on its most eye-catching area.
async function writePage(directory, config, images, publicUrl, linkPreview) {
  const crop = (width, height) => sharp(images.base).resize({ width, height, fit: 'cover', position: sharp.strategy.attention });
  const values = {
    title: escapeHtml(config.title),
    description: escapeHtml(`${games[config.game].rules}クリアするとイラストが変わります。`),
    themeColor: themes[config.theme].color,
    // A game whose image should stay behind the consent screen is built without preview images.
    preview: [
      ...(publicUrl ? [`<meta property="og:url" content="${escapeHtml(publicUrl)}">`] : []),
      ...(linkPreview ? [
        `<meta property="og:image" content="${escapeHtml(`${publicUrl ?? './'}card.jpg`)}">`,
        '<meta name="twitter:card" content="summary_large_image">',
        '<link rel="icon" href="./icon.png">',
        '<link rel="apple-touch-icon" href="./icon.png">',
      ] : ['<link rel="icon" href="data:,">']),
    ].join('\n  '),
  };
  const template = await readFile(path.join(root, 'src', 'index.html'), 'utf8');
  await Promise.all([
    writeFile(path.join(directory, 'index.html'), template.replace(/\{\{(\w+)\}\}/g, (_, key) => values[key])),
    ...(linkPreview ? [
      crop(1200, 630).jpeg({ quality: 84 }).toFile(path.join(directory, 'card.jpg')),
      crop(192, 192).png().toFile(path.join(directory, 'icon.png')),
    ] : []),
    sharp(images.base).resize({ width: 48 }).blur(2.5).webp({ quality: 70 }).toFile(path.join(directory, 'ambient.webp')),
  ]);
}

function partition(config, { width, height }) {
  if (config.game === 'blocks') {
    const { lines, revealFrom } = config.settings;
    return Array.from({ length: lines }, (_, index) => {
      const row = revealFrom === 'bottom' ? lines - 1 - index : index;
      const top = Math.floor(row * height / lines);
      return { left: 0, top, width, height: Math.floor((row + 1) * height / lines) - top };
    });
  }
  if (config.game === 'shooter' || config.game === 'breaker') {
    const tileWidth = width / tileColumns;
    const tileHeight = height / tileRows;
    return Array.from({ length: tileColumns * tileRows }, (_, index) => ({
      left: (index % tileColumns) * tileWidth,
      top: Math.floor(index / tileColumns) * tileHeight,
      width: tileWidth,
      height: tileHeight,
    }));
  }
  return [];
}

async function writeRewards(directory, config, images) {
  const regions = partition(config, images);
  const seals = [];
  await mkdir(path.join(directory, 'rewards'));
  const archives = images.rewards.flatMap((reward, stage) => [
    { id: `s${stage + 1}-full`, reward, region: null },
    ...regions.map((region, index) => ({ id: `s${stage + 1}-part-${index}`, reward, region })),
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
  for (let part = 0; part < 3; part++) {
    const entries = [];
    for (const { id, pieces } of seals) {
      const slot = (part + id.length) % 3;
      const values = Array.from({ length: 3 }, () => randomBytes(6).toString('base64url'));
      values[slot] = pieces[part];
      entries.push([id, values]);
    }
    await writeFile(path.join(directory, `seal-${part}.js`), `export default ${JSON.stringify(Object.fromEntries(entries))};\n`);
  }
  return regions;
}

async function exists(filename) {
  try { return await lstat(filename); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}

export async function build(filename, { warn = () => {} } = {}) {
  const { directory, config, imagePaths, credits, publicUrl, linkPreview } = await readConfig(filename);
  // Consent and progress are remembered per game and per consent text, so a changed text is asked again.
  const key = createHash('sha256').update(`${config.title}\n${config.consent.text}`).digest('hex').slice(0, 12);
  const output = path.join(directory, 'dist');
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
    if (current && (!current.isDirectory() || current.isSymbolicLink())) throw new Error('dist が通常のフォルダではありません。');
    staging = await mkdtemp(path.join(directory, '.dist-'));
    const images = await normalize(imagePaths);
    images.warnings.forEach(warn);
    if (config.game === 'territory') validateMask(config, images);
    const regions = await writeRewards(staging, config, images);
    await Promise.all([
      writePage(staging, config, images, publicUrl, linkPreview),
      ...[...common, `${config.game}.js`, ...(config.game === 'territory' ? ['territory-model.js'] : [])].map(file =>
        copyFile(path.join(root, 'src', file), path.join(staging, file))),
      copyFile(path.join(root, 'LICENSE'), path.join(staging, 'LICENSE')),
      copyFile(path.join(zipDir, 'LICENSE'), path.join(staging, 'zip.js-LICENSE')),
      copyFile(path.join(zipDir, 'dist', 'zip.min.js'), path.join(staging, 'zip.min.js')),
      writeFile(path.join(staging, 'base.webp'), images.base),
      writeFile(path.join(staging, 'game.json'), JSON.stringify({ ...config, key, width: images.width, height: images.height, regions }, null, 2)),
    ]);
    if (config.game === 'shooter') {
      await mkdir(path.join(staging, 'enemies'));
      await Promise.all(['scout', 'heavy', 'mid', 'boss'].map(role => copyFile(
        path.join(root, 'assets', 'enemies', config.enemyPack, `${role}.webp`), path.join(staging, 'enemies', `${role}.webp`),
      )));
      await copyFile(path.join(root, 'assets', 'NOTICE.md'), path.join(staging, 'ASSETS.md'));
    }
    if (credits) await writeFile(path.join(staging, 'CREDITS.txt'), `${credits}\n`);
    // The previous build stays beside the new files until the new directory is in place.
    if (current) {
      const previous = `${staging}-old`;
      await rename(output, previous);
      backup = previous;
    }
    await rename(staging, output);
    completed = true;
    return output;
  } finally {
    try {
      if (backup && !completed) await rename(backup, output);
      for (const generated of [staging, completed ? backup : null]) {
        if (generated && isInside(directory, generated) && path.dirname(generated) === directory) {
          await rm(generated, { force: true, recursive: true });
        }
      }
    } finally {
      await lock.close();
      await rm(lockPath, { force: true });
    }
  }
}

function validateMask(config, { width, height }) {
  const { columns, rows } = boardDimensions(width, height);
  const board = makeBoard(columns, rows, config.settings.mask);
  if (!board.targetCells) throw new Error('キャラクターの範囲に有効なマスがありません。');
  return board;
}

// Drafts the territory polygon from a cut-out's transparency, or from where the base and first reward differ.
export async function autoMask(filename, cutout) {
  const source = await localWorkPath(filename);
  const raw = JSON.parse((await readFile(source, 'utf8')).replace(/^\uFEFF/, ''));
  if (raw.game !== 'territory') throw new Error('マスクを設定できるのは陣取りです。');
  const directory = path.dirname(source);
  const reward = raw.images?.rewards?.[0] ?? raw.images?.reward;
  if (typeof raw.images?.base !== 'string' || (!cutout && typeof reward !== 'string')) throw new Error('images に基本画像と報酬画像を指定してください。');
  const base = sharp(path.resolve(directory, raw.images.base), { limitInputPixels: 30_000_000 }).autoOrient();
  const { width: fullWidth, height: fullHeight } = (await base.metadata()).autoOrient;
  const width = 96;
  const height = Math.max(8, Math.round(width * fullHeight / fullWidth));
  const pixels = image => image.resize({ width, height, fit: 'cover' }).ensureAlpha().raw().toBuffer();
  const first = await pixels(cutout ? sharp(cutout, { limitInputPixels: 30_000_000 }).autoOrient() : base);
  const second = cutout ? null : await pixels(sharp(path.resolve(directory, reward), { limitInputPixels: 30_000_000 }).autoOrient());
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
  const mask = [
    ...sides.map((side, index) => point(side.left, middle(side, index))),
    ...sides.map((side, index) => point(side.right, middle(side, index))).reverse(),
  ];
  raw.settings = { ...raw.settings, mask };
  await writeFile(source, `${JSON.stringify(raw, null, 2)}\n`);
  return maskPreview(filename);
}

export async function maskPreview(filename) {
  const { directory, config, imagePaths } = await readConfig(filename);
  if (config.game !== 'territory') throw new Error('マスクを設定できるのは陣取りです。');
  const images = await normalize(imagePaths);
  const board = validateMask(config, images);
  const width = images.width / board.width;
  const height = images.height / board.height;
  const cells = [];
  for (let index = 0; index < board.target.length; index++) {
    if (!board.target[index]) continue;
    cells.push(`<rect x="${index % board.width * width}" y="${Math.floor(index / board.width) * height}" width="${width}" height="${height}" />`);
  }
  const points = config.settings.mask.map(([x, y]) => `${x * images.width},${y * images.height}`).join(' ');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${images.width}" height="${images.height}"><g fill="#44e4eb" fill-opacity=".32" stroke="#324d71" stroke-opacity=".45">${cells.join('')}</g><polygon points="${points}" fill="none" stroke="#fff" stroke-width="4"/></svg>`;
  const output = path.join(directory, 'mask-preview.png');
  if ((await exists(output))?.isSymbolicLink()) throw new Error('マスクの出力先にリンクが設定されています。');
  await sharp(images.base).composite([{ input: Buffer.from(svg) }]).png().toFile(output);
  return output;
}
