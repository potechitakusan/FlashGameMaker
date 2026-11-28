import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { Uint8ArrayReader, Uint8ArrayWriter, ZipReader, ZipWriter } from '@zip.js/zip.js';
import sharp from 'sharp';
import { autoMask, build, maskPreview } from '../tools/build.mjs';
import { readConfig, work } from '../tools/config.mjs';
import { generate } from '../tools/providers.mjs';
import { clearLines } from '../src/blocks.js';
import { bounce, breakGoal } from '../src/breaker.js';
import { pickQuestions, quizWon } from '../src/quiz.js';
import { tileCap } from '../src/shooter.js';
import { closeTrail, makeBoard } from '../src/territory-model.js';

test('lines cleared in the same move are counted together', () => {
  const result = clearLines([[0, 0, 0], [1, 0, 2], [1, 1, 2], [2, 3, 1]], 3);
  assert.equal(result.lines, 2);
  assert.deepEqual(result.rows, [[0, 0, 0], [0, 0, 0], [0, 0, 0], [1, 0, 2]]);
});

test('territory only counts captured target cells and keeps each hazard reachable', () => {
  const target = [[.1, .1], [.42, .1], [.42, .9], [.1, .9]];
  const hazard = { x: 5.1, y: 3.8 };
  const board = makeBoard(8, 8, target);
  const vertical = x => Array.from({ length: 6 }, (_, row) => (row + 1) * board.width + x);
  assert.equal(closeTrail(board, vertical(6), [hazard]), 0);
  assert.equal(closeTrail(board, vertical(4), [hazard]), board.targetCells);
  assert.equal(board.claimed[3 * 8 + 5], 0);
});

test('shooter stops revealing at 50% until the final boss phase', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(tileCap), [24, 24, 24, 24, 24, 47]);
});

test('quiz applies the strict percentage and the inclusive minimum independently', () => {
  assert.equal(quizWon(3, { questions: Array(5), rate: 60 }), false);
  assert.equal(quizWon(4, { questions: Array(5), rate: 60 }), true);
  assert.equal(quizWon(3, { questions: Array(5), minimumCorrect: 3 }), true);
  assert.equal(quizWon(2, { questions: Array(9), count: 3, rate: 60 }), true);
  assert.deepEqual([0, 1, 2].map(level => pickQuestions({ questions: ['a', 'b', 'c', 'd', 'e'], count: 2 }, level)), [['a', 'b'], ['c', 'd'], ['e', 'a']]);
});

test('brick breaker rounds its goal up and reflects the ball off the side it struck', () => {
  assert.deepEqual([10, 80, 100].map(breakGoal), [5, 39, 48]);
  assert.deepEqual(bounce({ x: 30, y: 44, vx: 50, vy: -90 }, 0, 0, 60, 40), { vx: 50, vy: 90 });
  assert.deepEqual(bounce({ x: 63, y: 20, vx: -50, vy: -90 }, 0, 0, 60, 40), { vx: 50, vy: -90 });
  assert.equal(bounce({ x: 30, y: 47, vx: 50, vy: -90 }, 0, 0, 60, 40), null);
});

async function project(t) {
  await mkdir(work, { recursive: true });
  const directory = await mkdtemp(path.join(work, '.test-game-'));
  t.after(() => rm(directory, { recursive: true, force: true, maxRetries: 4 }));
  await Promise.all(['base', 'reward'].map((id, index) => sharp({
    create: { width: 138, height: 104, channels: 3, background: index ? '#ff4a63' : '#33a9af' },
  }).png().toFile(path.join(directory, `${id}.png`))));
  const file = path.join(directory, 'game.json');
  const save = raw => writeFile(file, JSON.stringify({ images: { base: 'base.png', reward: 'reward.png' }, ...raw }));
  return { directory, file, save };
}

test('each game builds with its selected theme and enemy pack, with encrypted reward files', async t => {
  const { directory, file, save } = await project(t);
  const samples = {
    blocks: { lines: 3 },
    territory: { mask: [[.1, .1], [.9, .1], [.8, .9], [.1, .8]] },
    shooter: {},
    quiz: { questions: [{ text: '確認用', choices: ['A', 'B'], answer: 0 }] },
    breaker: { lives: 5 },
  };
  const page = { title: '<月> & "星"', author: 'テスト作者', links: [{ label: '作品集', url: 'https://example.com/works' }], url: 'https://example.com/play' };
  for (const [game, settings] of Object.entries(samples)) {
    await save({ game, theme: 'ribbon', enemyPack: 'paper', settings, ...page });
    if (game === 'territory') assert.equal(await maskPreview(file), path.join(directory, 'mask-preview.png'));
    const output = await build(file);
    const manifest = JSON.parse(await readFile(path.join(output, 'game.json')));
    assert.equal(manifest.game, game);
    assert.equal(manifest.theme, 'ribbon');
    assert.equal(manifest.enemyPack, 'paper');
    const filenames = await readdir(output);
    assert.deepEqual(filenames.filter(name => name.endsWith('.webp')), ['ambient.webp', 'base.webp']);
    assert.deepEqual(manifest.author, { name: 'テスト作者' });
    assert.equal(manifest.links[0].url, 'https://example.com/works');
    assert.equal(manifest.url, undefined);
    const html = await readFile(path.join(output, 'index.html'), 'utf8');
    assert.ok(html.includes('<title>&#60;月&#62; &#38; &#34;星&#34;</title>'));
    assert.ok(html.includes('content="https://example.com/play/card.jpg"'));
    assert.ok(!html.includes('{{'));
    assert.deepEqual(await sharp(path.join(output, 'card.jpg')).metadata().then(({ width, height }) => [width, height]), [1200, 630]);
    assert.equal((await readdir(path.join(output, 'rewards'))).length, manifest.regions.length + 1);
    assert.equal(manifest.stages, 1);
    assert.deepEqual(manifest.consent, { text: 'ようこそ！', button: '同意してはじめる' });
    assert.equal(manifest.allowSave, false);
    assert.match(manifest.key, /^[0-9a-f]{12}$/);
    if (game === 'breaker') assert.equal(manifest.regions.length, 48);
    if (game === 'shooter') {
      assert.equal(manifest.regions.length, 48);
      const boss = await readFile(path.join(output, 'enemies', 'boss.webp'));
      assert.deepEqual(boss, await readFile(new URL('../assets/enemies/paper/boss.webp', import.meta.url)));
    } else assert.ok(!filenames.includes('enemies'));

    const archive = await readFile(path.join(output, 'rewards', 's1-full.zip'));
    const reader = new ZipReader(new Uint8ArrayReader(archive), { useWebWorkers: false });
    const [entry] = await reader.getEntries();
    assert.ok(entry.encrypted);
    await assert.rejects(entry.getData(new Uint8ArrayWriter(), { password: 'invalid' }));
    const password = (await Promise.all([0, 1, 2].map(async index => {
      const data = await readFile(path.join(output, `seal-${index}.js`), 'utf8');
      return JSON.parse(data.slice('export default '.length).trimEnd().slice(0, -1))['s1-full'][(index + 7) % 3];
    }))).join('');
    const decoded = await entry.getData(new Uint8ArrayWriter(), { password, checkSignature: true });
    assert.equal((await sharp(decoded).metadata()).format, 'webp');
    await reader.close();
  }
  const original = await readFile(path.join(directory, 'dist', 'game.json'));
  await save({ game: 'blocks', images: { base: 'missing.webp', reward: 'reward.png' } });
  await assert.rejects(build(file));
  assert.deepEqual(await readFile(path.join(directory, 'dist', 'game.json')), original);
  await save({ game: 'quiz' });
  await assert.rejects(readConfig(file), /questions/);
  await save({ game: 'breaker', links: [{ label: '危険なリンク', url: 'javascript:alert(1)' }] });
  await assert.rejects(readConfig(file), /https/);
  const warnings = [];
  await sharp({ create: { width: 104, height: 138, channels: 3, background: '#445566' } }).png().toFile(path.join(directory, 'tall.png'));
  await save({ game: 'breaker', images: { base: 'base.png', reward: 'tall.png' } });
  await build(file, { warn: message => warnings.push(message) });
  assert.match(warnings[0], /縦横比/);

  await save({ game: 'blocks', images: { base: 'base.png', rewards: ['reward.png', 'tall.png', 'base.png'] }, settings: { lines: 2 },
    consent: '18歳以上の方のみ遊べます。', allowSave: true, linkPreview: false });
  const staged = await build(file);
  const stagedManifest = JSON.parse(await readFile(path.join(staged, 'game.json')));
  assert.equal(stagedManifest.stages, 3);
  assert.equal(stagedManifest.consent.text, '18歳以上の方のみ遊べます。');
  assert.notEqual(stagedManifest.key, JSON.parse(original).key);
  assert.deepEqual((await readdir(path.join(staged, 'rewards'))).filter(name => name.endsWith('-full.zip')), ['s1-full.zip', 's2-full.zip', 's3-full.zip']);
  assert.equal((await readdir(path.join(staged, 'rewards'))).length, 9);
  assert.ok(!(await readdir(staged)).some(name => name === 'card.jpg' || name === 'icon.png'));
  assert.ok(!(await readFile(path.join(staged, 'index.html'), 'utf8')).includes('og:image'));
  await save({ game: 'blocks', images: { base: 'base.png', reward: 'reward.png', rewards: ['reward.png'] } });
  await assert.rejects(readConfig(file), /どちらか一方/);
});

test('the territory mask is drafted from the difference between the two images or from a cut-out', async t => {
  const { directory, file, save } = await project(t);
  const patch = await sharp({ create: { width: 46, height: 60, channels: 3, background: '#ffe14a' } }).png().toBuffer();
  await sharp(path.join(directory, 'base.png')).composite([{ input: patch, left: 60, top: 24 }]).png().toFile(path.join(directory, 'changed.png'));
  await save({ game: 'territory', images: { base: 'base.png', reward: 'changed.png' } });
  assert.equal(await autoMask(file), path.join(directory, 'mask-preview.png'));
  const inside = mask => {
    const xs = mask.map(([x]) => x);
    const ys = mask.map(([, y]) => y);
    return [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  };
  const [left, right, top, bottom] = inside(JSON.parse(await readFile(file, 'utf8')).settings.mask);
  assert.ok(Math.abs(left - 60 / 138) < .04 && Math.abs(right - 106 / 138) < .04, `${left} ${right}`);
  assert.ok(Math.abs(top - 24 / 104) < .06 && Math.abs(bottom - 84 / 104) < .06, `${top} ${bottom}`);
  await build(file);

  const cutout = await sharp({ create: { width: 138, height: 104, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: await sharp(patch).resize(30, 80).toBuffer(), left: 10, top: 12 }]).png().toBuffer();
  await writeFile(path.join(directory, 'cutout.png'), cutout);
  await autoMask(file, path.join(directory, 'cutout.png'));
  const [cutLeft, cutRight] = inside(JSON.parse(await readFile(file, 'utf8')).settings.mask);
  assert.ok(Math.abs(cutLeft - 10 / 138) < .04 && Math.abs(cutRight - 40 / 138) < .04, `${cutLeft} ${cutRight}`);
  await assert.rejects(autoMask(file, path.join(directory, 'base.png')), /透明/);
  await save({ game: 'territory', images: { base: 'base.png', reward: 'base.png' } });
  await assert.rejects(autoMask(file), /違いが小さく/);
});

test('image providers accept their documented response formats and write local WebP output', async t => {
  const { directory, file } = await project(t);
  const auth = ['NOVELAI_API_TOKEN', 'PIXAI_API_KEY'];
  const original = auth.map(key => process.env[key]);
  for (const key of auth) process.env[key] = 'fixture-token';
  t.after(() => auth.forEach((key, index) => {
    if (original[index] === undefined) delete process.env[key];
    else process.env[key] = original[index];
  }));
  const png = await readFile(path.join(directory, 'base.png'));
  const writer = new ZipWriter(new Uint8ArrayWriter(), { useWebWorkers: false });
  await writer.add('image.png', new Uint8ArrayReader(png), { level: 0 });
  const zip = await writer.close();
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const endpoint = new URL(url);
    requests.push(endpoint.pathname);
    if (endpoint.hostname !== 'assets.example.test') assert.equal(options.headers.Authorization, 'Bearer fixture-token');
    if (endpoint.pathname === '/ai/generate-image') {
      assert.equal(JSON.parse(options.body).input, 'night greenhouse');
      return new Response(zip, { status: 201 });
    }
    if (endpoint.pathname === '/v2/image/create') {
      assert.equal(JSON.parse(options.body).modelVersionId, '123');
      return Response.json({ id: '123' });
    }
    if (endpoint.pathname === '/v2/task/123') {
      return Response.json({ status: 'completed', outputs: { mediaUrls: ['https://assets.example.test/image.png'] } });
    }
    assert.equal(options.headers, undefined);
    return new Response(png);
  });
  await writeFile(file, JSON.stringify({ prompt: 'night greenhouse', model: 'fixture-model', modelVersionId: '123' }));
  for (const service of ['novelai', 'pixai']) {
    const output = path.join(directory, `${service}.webp`);
    assert.equal(await generate(service, file, output), output);
    assert.equal((await sharp(await readFile(output)).metadata()).format, 'webp');
    await assert.rejects(generate(service, file, output), /同名/);
  }
  assert.deepEqual(requests, ['/ai/generate-image', '/v2/image/create', '/v2/task/123', '/image.png']);
});
