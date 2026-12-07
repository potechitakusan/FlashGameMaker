import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { Uint8ArrayReader, Uint8ArrayWriter, ZipReader, ZipWriter } from '@zip.js/zip.js';
import sharp from 'sharp';
import { autoMask, build, maskPreview } from '../tools/build.mjs';
import { readConfig, root, work } from '../tools/config.mjs';
import { adoptEnv, filledSample, loadEnv } from '../tools/env.mjs';
import { generate } from '../tools/providers.mjs';
import { clearLines, softLanding } from '../src/blocks.js';
import { bounce, breakGoal } from '../src/breaker.js';
import { consentTextParts } from '../src/game-ui.js';
import { dealJigsaw } from '../src/jigsaw.js';
import { puzzleGames } from '../src/catalog.js';
import { pickQuestions, quizProgress, quizWon } from '../src/quiz.js';
import { tileCap } from '../src/shooter.js';
import { bossPattern, formations, makeEnemy, placeEnemy, shieldClosed } from '../src/shooter-patterns.js';
import { earnedStars, roundSettings } from '../src/round-rules.js';
import { aimBeam, beamTouches, closeTrail, launchBarrier, makeBoard } from '../src/territory-model.js';

test('consent text links bare URLs and titles while preserving punctuation and untrusted text', () => {
  const text = 'ご確認ください。\n[利用規約](https://example.com/rules_(jp)?a=1&b=2)\n' +
    '詳細（https://example.org/about）。英語(http://example.net/path).\n' +
    String.raw`[ページタイトル]\(https\://example.com)` + '\n[無効](javascript:alert(1)) <img src=x>';
  assert.deepEqual(consentTextParts(text), [
    'ご確認ください。\n', { label: '利用規約', href: 'https://example.com/rules_(jp)?a=1&b=2' },
    '\n詳細（', { label: 'https://example.org/about', href: 'https://example.org/about' },
    '）。英語(', { label: 'http://example.net/path', href: 'http://example.net/path' },
    ').\n', { label: 'ページタイトル', href: 'https://example.com/' },
    '\n[無効](javascript:alert(1)) <img src=x>',
  ]);
  assert.deepEqual(consentTextParts('ようこそ！\n続けますか？'), ['ようこそ！\n続けますか？']);
});

test('lines cleared in the same move are counted together', () => {
  const result = clearLines([[0, 0, 0], [1, 0, 2], [1, 1, 2], [2, 3, 1]], 3);
  assert.equal(result.lines, 2);
  assert.deepEqual(result.rows, [[0, 0, 0], [0, 0, 0], [0, 0, 0], [1, 0, 2]]);
});

test('soft blocks fill the landing row first and use the row above for the remaining cells', () => {
  const board = [
    [0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0],
    [1, 1, 0, 1, 1, 1, 0, 0],
    [1, 1, 0, 1, 1, 1, 0, 0],
    [0, 0, 0, 0, 1, 1, 0, 0],
  ];
  const positions = softLanding(board, 2, 5, -1);
  assert.deepEqual(positions, [[2, 5], [1, 5], [0, 5], [3, 5], [2, 4]]);
  for (const [x, y] of positions) board[y][x] = -1;
  assert.deepEqual(board.slice(-3), [
    [1, 1, 0, 1, 1, 1, 0, 0], [1, 1, -1, 1, 1, 1, 0, 0], [-1, -1, -1, -1, 1, 1, 0, 0],
  ]);
});

test('soft blocks obey the selected side and only spread over supported cells', () => {
  const floor = Array.from({ length: 7 }, () => Array(8).fill(0));
  assert.deepEqual(softLanding(floor, 3, 6, -1).map(([x]) => x), [3, 2, 1, 0, 4]);
  assert.deepEqual(softLanding(floor, 3, 6, 1).map(([x]) => x), [3, 4, 5, 6, 7]);
  floor[6] = [1, 1, 0, 1, 1, 0, 1, 1];
  assert.deepEqual(softLanding(floor, 3, 5, 1), [[3, 5], [4, 5], [3, 4], [4, 4], [3, 3]]);
  assert.equal(clearLines([[1, 1, -2, 1]], 4).lines, 1);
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

test('territory beams extend along one axis and drop a barrier from the end of the beam', () => {
  const enemy = { x: 4, y: 3 };
  assert.deepEqual([[1, 2], [9, 5], [3, 0], [7, 8]].map(([x, y]) => {
    const { endX, endY } = aimBeam(enemy, { x, y }, 10, 12);
    return [endX, endY];
  }), [[0, 3], [10, 3], [4, 0], [4, 12]]);
  const beam = aimBeam(enemy, { x: 9, y: 2 }, 10, 12);
  assert.ok(beamTouches(beam, 8.5, 3.5));
  assert.ok(!beamTouches(beam, 8.5, 4.5));
  assert.ok(!beamTouches(beam, 8.5, 3.5, .5));
  assert.ok(!beamTouches(beam, 3.5, 3.5));
  assert.deepEqual(launchBarrier(beam, { x: 6, y: 6 }), { x: 10, y: 3, dx: -4, dy: 3 });
});

test('shooter stops revealing at 50% until the final boss phase', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(tileCap), [24, 24, 24, 24, 24, 47]);
});

test('shooter formations, enemy roles and boss attack thresholds differ', () => {
  assert.equal(new Set(formations.map(formation => formation.name)).size, 4);
  const diver = makeEnemy('diver', { index: 1 });
  const scout = makeEnemy('scout', { index: 1 });
  assert.ok(placeEnemy(diver, 2.8).y > placeEnemy(scout, 2.8).y + 55);
  assert.notDeepEqual(placeEnemy(scout, 2), placeEnemy({ ...scout, formation: 2 }, 2));
  assert.equal(shieldClosed(makeEnemy('shield', { index: 0 }), .8), true);
  assert.equal(shieldClosed(makeEnemy('shield', { index: 0 }), 1.7), false);
  assert.deepEqual([42, 28, 14].map(hp => bossPattern(hp, 42)), ['spread', 'wave', 'laser']);
});

test('round modifiers leave first-stage defaults and configured opt-outs intact', () => {
  const settings = { bulletSpeed: 100 };
  assert.deepEqual(roundSettings('shooter', 0, settings), { settings, rule: null });
  const { rule, settings: varied } = roundSettings('shooter', 1, settings, () => 0);
  assert.match(rule, /連射/);
  assert.equal(varied.bulletSpeed, 78);
  assert.equal(settings.bulletSpeed, 100);
  assert.equal(roundSettings('shooter', 1, { ...settings, randomRule: false }).rule, null);
  assert.equal(earnedStars(true, { misses: 0, seconds: 200, combo: 3 }), 3);
  assert.equal(earnedStars(true, { misses: 1, seconds: 200, combo: 1 }), 1);
  assert.equal(earnedStars(false, { misses: 0, seconds: 1, combo: 3 }), 0);
});

test('quiz applies the strict percentage and the inclusive minimum independently', () => {
  assert.equal(quizWon(3, { questions: Array(5), rate: 60 }), false);
  assert.equal(quizWon(4, { questions: Array(5), rate: 60 }), true);
  assert.equal(quizWon(3, { questions: Array(5), minimumCorrect: 3 }), true);
  assert.equal(quizWon(2, { questions: Array(9), count: 3, rate: 60 }), true);
});

test('quiz draws unique questions and reorders choices without changing their correct answer', () => {
  const questions = Array.from({ length: 20 }, (_, index) => ({
    text: `問題${index}`,
    choices: ['A', 'B', 'C', 'D'].slice(0, 2 + index % 3),
    answer: 1,
    imageRegion: [.2, .3, .4, .5],
  }));
  const original = structuredClone(questions);
  const settings = { questions, count: 4 };
  assert.deepEqual(pickQuestions(settings, () => .99), questions.slice(0, 4).map((question, number) => ({ ...question, number })));
  const draw = pickQuestions(settings, () => 0);
  assert.deepEqual(draw.map(question => question.text), questions.slice(1, 5).map(question => question.text));
  for (const [index, question] of draw.entries()) {
    const source = questions[index + 1];
    assert.notDeepEqual(question.choices, source.choices);
    assert.deepEqual([...question.choices].sort(), source.choices);
    assert.equal(question.choices[question.answer], source.choices[source.answer]);
    assert.deepEqual(question.imageRegion, source.imageRegion);
  }
  assert.deepEqual(questions, original);
});

test('quiz remembers correctly answered numbers, draws only unanswered questions, and clears at 80 percent', () => {
  const values = new Map();
  const store = { read: key => values.get(key), write: (key, value) => values.set(key, value), remove: key => values.delete(key) };
  const questions = Array.from({ length: 6 }, (_, number) => ({ text: String(number), choices: ['A', 'B'], answer: 0 }));
  const progress = quizProgress(questions.length, store);
  for (const number of [0, 1, 2, 2, 3]) progress.remember(number);
  const replay = quizProgress(questions.length, store);
  assert.deepEqual([...replay.answered()], [0, 1, 2, 3]);
  assert.deepEqual(pickQuestions({ questions, count: 4, answered: replay.answered() }, () => .99).map(question => question.number), [4, 5]);
  replay.remember(4);
  assert.equal(values.size, 0);
  replay.remember(5);
  assert.deepEqual([...progress.answered()], [5]);
});

test('quiz can store answer numbers across multiple cookie-sized parts', () => {
  const values = new Map();
  const store = { read: key => values.get(key), write: (key, value) => values.set(key, value), remove: key => values.delete(key) };
  const progress = quizProgress(30000, store);
  for (const number of [1, 11999, 12000, 29999]) progress.remember(number);
  assert.equal(values.size, 3);
  assert.ok([...values.values()].every(value => value.length <= 2000));
  assert.deepEqual([...progress.answered()], [1, 11999, 12000, 29999]);
});

test('jigsaw rerolls the target and choice set while preserving one answer and two removable decoys', () => {
  const random = () => 0;
  const first = dealJigsaw([0, 1], undefined, random);
  const reroll = dealJigsaw([0, 1], first, random);
  const last = dealJigsaw([1], reroll, random);
  assert.deepEqual([first.target, reroll.target, last.target], [0, 1, 1]);
  for (const [index, turn] of [first, reroll, last].entries()) {
    assert.equal(new Set(turn.choices).size, 4);
    assert.equal(turn.choices.filter(choice => choice === turn.target).length, 1);
    assert.equal(new Set(turn.removed).size, 2);
    assert.ok(turn.removed.every(choice => choice !== turn.target && turn.choices.includes(choice)));
    if (index) assert.ok(turn.choices.some(choice => ![first, reroll][index - 1].choices.includes(choice)));
  }
  assert.deepEqual(roundSettings('jigsaw', 1, {}), { settings: {}, rule: null });
});

test('brick breaker rounds its goal up and reflects the ball off the side it struck', () => {
  assert.deepEqual([10, 80, 100].map(breakGoal), [5, 39, 48]);
  assert.deepEqual(bounce({ x: 30, y: 44, vx: 50, vy: -90 }, 0, 0, 60, 40), { vx: 50, vy: 90 });
  assert.deepEqual(bounce({ x: 63, y: 20, vx: -50, vy: -90 }, 0, 0, 60, 40), { vx: 50, vy: -90 });
  assert.equal(bounce({ x: 30, y: 47, vx: 50, vy: -90 }, 0, 0, 60, 40), null);
});

test('values written in Sample.env.txt move to .env, and the form is emptied again', async t => {
  await mkdir(work, { recursive: true });
  const directory = await mkdtemp(path.join(work, '.test-env-'));
  t.after(() => rm(directory, { recursive: true, force: true, maxRetries: 4 }));
  const names = ['FGM_TEST_ID', 'FGM_TEST_TOKEN', 'FGM_TEST_KEPT', 'FGM_TEST_SHELL'];
  t.after(() => names.forEach(name => { delete process.env[name]; }));
  const sample = path.join(directory, 'Sample.env.txt');
  await writeFile(sample, '\uFEFF# 説明\r\nFGM_TEST_ID=\r\nFGM_TEST_TOKEN= fixture value # 後ろのメモ\r\nFGM_TEST_SHELL=from-file\r\n');
  await writeFile(path.join(directory, '.env'), 'FGM_TEST_KEPT=earlier\nFGM_TEST_TOKEN=old\n');
  assert.deepEqual((await filledSample(directory)).sort(), ['FGM_TEST_SHELL', 'FGM_TEST_TOKEN']);
  assert.deepEqual((await adoptEnv(directory)).sort(), ['FGM_TEST_SHELL', 'FGM_TEST_TOKEN']);
  assert.equal(await readFile(sample, 'utf8'), '# 説明\r\nFGM_TEST_ID=\r\nFGM_TEST_TOKEN=\r\nFGM_TEST_SHELL=\r\n');
  assert.deepEqual(await filledSample(directory), []);
  await assert.rejects(adoptEnv(directory), /値が書かれていません/);
  process.env.FGM_TEST_SHELL = 'from-shell';
  await loadEnv(directory);
  assert.deepEqual(names.map(name => process.env[name]), [undefined, 'fixture value', 'earlier', 'from-shell']);
  // The form that ships with the kit never carries values.
  assert.deepEqual(await filledSample(), []);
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

test('vowel stage timers respect language, level and longer English overrides', async t => {
  const { file, save } = await project(t);
  for (const [game, expected] of [['vowel-ja', [7, 10, 10, 10, 10, 22]], ['vowel-en', [10, 15, 15, 15, 22, 22]]]) {
    const stages = [{ level: 1 }, { level: 2 }, { level: 3 }, { level: 2, timeLimitSec: 6 },
      { level: 3, timeLimitSec: 22 }, { level: 1, timeLimitSec: 22 }];
    await save({ game, images: undefined, stages: stages.map((settings, i) => ({
      ...(i === 0 && { base: 'base.png' }), reward: 'reward.png', settings,
    })) });
    const { config } = await readConfig(file);
    assert.deepEqual(config.games[0].stages.map(stage => stage.settings.timeLimitSec), expected);
  }
});

test('rotating pieces cover an inherited picture exactly at every level and lock uniform regions', async t => {
  const { file, save } = await project(t);
  await save({ game: 'rotate-tiles', images: undefined, stages: [1, 2, 3].map(level => ({
    ...(level === 1 && { base: 'base.png' }), reward: 'reward.png', settings: { level },
  })) });
  const output = await build(file);
  const { games: [game] } = JSON.parse(await readFile(path.join(output, 'game.json')));
  for (const [i, stage] of game.stages.entries()) {
    assert.equal(Boolean(stage.base), i === 0);
    assert.equal(stage.fixedTiles.length, [12, 20, 24][i]);
    const pixels = new Uint8Array(stage.width * stage.height);
    for (const { left, top, width, height } of stage.regions) {
      for (let y = top; y < top + height; y++) for (let x = left; x < left + width; x++) pixels[y * stage.width + x]++;
    }
    assert.ok(pixels.every(value => value === 1));
  }
  for (const [kind, options] of [['jewel-pop', { level: 4 }], ['vowel-ja', { timeLimitSec: 2 }],
    ['vowel-en', { defaultOrder: 'abc' }], ['rotate-tiles', { rounds: 2 }]]) {
    await save({ game: kind, settings: options });
    await assert.rejects(readConfig(file));
  }
});

test('each game builds with its selected theme and enemy pack, with encrypted reward files', async t => {
  const { directory, file, save } = await project(t);
  const samples = {
    blocks: { lines: 3 },
    territory: { mask: [[.1, .1], [.9, .1], [.8, .9], [.1, .8]] },
    shooter: {},
    quiz: { questions: [{ text: '確認用', choices: ['A', 'B'], answer: 0 }] },
    breaker: { lives: 5 },
    jigsaw: {},
    ...Object.fromEntries(puzzleGames.map(kind => [kind, {}])),
  };
  const page = { title: '<月> & "星"', author: 'テスト作者', links: [{ label: '作品集', url: 'https://example.com/works' }], url: 'https://example.com/play' };
  for (const [game, settings] of Object.entries(samples)) {
    await save({ game, theme: 'ribbon', enemyPack: 'paper', settings, ...page });
    if (game === 'territory') assert.deepEqual(await maskPreview(file), [path.join(directory, 'mask-preview.png')]);
    const output = await build(file);
    const manifest = JSON.parse(await readFile(path.join(output, 'game.json')));
    const [entry] = manifest.games;
    const [stage] = entry.stages;
    assert.equal(manifest.games.length, 1);
    assert.equal(manifest.menu, false);
    assert.equal(entry.game, game);
    assert.equal(entry.id, game);
    assert.equal(manifest.theme, 'ribbon');
    assert.equal(entry.enemyPack, 'paper');
    const filenames = await readdir(output);
    const images = [`${game}-ambient.webp`, `${game}-s1.webp`, `${game}-thumb.webp`];
    if (game === 'laser-mirror') images.push('laser-pieces.webp');
    assert.deepEqual((await readdir(path.join(output, 'images'))).sort(), images.sort());
    assert.equal(stage.base, `images/${game}-s1.webp`);
    assert.deepEqual(manifest.author, { name: 'テスト作者' });
    assert.equal(manifest.links[0].url, 'https://example.com/works');
    assert.equal(manifest.url, undefined);
    const html = await readFile(path.join(output, 'index.html'), 'utf8');
    assert.ok(html.includes('<title>&#60;月&#62; &#38; &#34;星&#34;</title>'));
    assert.ok(html.includes('content="https://example.com/play/card.jpg"'));
    assert.ok(html.includes(`data-game="${game}"`) && html.includes('src="./app.js"'));
    assert.ok(html.includes(`data-game="${game}" data-theme="ribbon">`));
    assert.ok(html.includes('name="color-scheme" content="dark"'));
    assert.ok(!html.includes('{{'));
    assert.deepEqual(await sharp(path.join(output, 'card.jpg')).metadata().then(({ width, height }) => [width, height]), [1200, 630]);
    assert.equal((await readdir(path.join(output, 'rewards'))).length, stage.regions.length + 1);
    assert.equal(entry.stageSelect, 'sequence');
    assert.deepEqual(manifest.consent, { text: 'ようこそ！', button: '同意してはじめる' });
    assert.equal(manifest.allowSave, false);
    assert.match(manifest.id, /^[0-9a-f]{12}$/);
    assert.match(manifest.consentKey, /^[0-9a-f]{12}$/);
    if (['territory', 'shooter', 'breaker'].includes(game)) assert.equal(stage.regions.length, 48);
    if (game === 'breaker') assert.equal(stage.settings.paddleSide, 'bottom');
    if (puzzleGames.includes(game)) {
      assert.equal(stage.settings.level, 1);
      assert.equal(stage.regions.length, game === 'jewel-pop' ? 48 : game === 'rotate-tiles' ? 12 : 24);
      if (game === 'rotate-tiles') assert.equal(stage.fixedTiles.length, 12);
    }
    if (game === 'jigsaw') {
      const tileWidth = stage.width / 4;
      const tileHeight = stage.height / 6;
      assert.ok(Number.isInteger(tileWidth) && Number.isInteger(tileHeight));
      assert.deepEqual(stage.regions, Array.from({ length: 24 }, (_, index) => ({
        left: index % 4 * tileWidth, top: Math.floor(index / 4) * tileHeight, width: tileWidth, height: tileHeight,
      })));
    }
    if (game === 'shooter' || game === 'territory') {
      const boss = await readFile(path.join(output, 'enemies', 'paper', 'boss.webp'));
      assert.deepEqual(boss, await readFile(new URL('../assets/enemies/paper/boss.webp', import.meta.url)));
    } else assert.ok(!filenames.includes('enemies'));

    const sealId = `${game}-s1-full`;
    const archive = await readFile(path.join(output, 'rewards', `${sealId}.zip`));
    const reader = new ZipReader(new Uint8ArrayReader(archive), { useWebWorkers: false });
    const [zipped] = await reader.getEntries();
    assert.ok(zipped.encrypted);
    await assert.rejects(zipped.getData(new Uint8ArrayWriter(), { password: 'invalid' }));
    const password = (await Promise.all([0, 1, 2].map(async index => {
      const data = await readFile(path.join(output, `seal-${index}.js`), 'utf8');
      return JSON.parse(data.slice('export default '.length).trimEnd().slice(0, -1))[sealId][(index + sealId.length) % 3];
    }))).join('');
    const decoded = await zipped.getData(new Uint8ArrayWriter(), { password, checkSignature: true });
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
  await save({ game: 'breaker', settings: { paddleSide: 'left' } });
  await assert.rejects(readConfig(file), /paddleSide/);
  const warnings = [];
  await sharp({ create: { width: 104, height: 138, channels: 3, background: '#445566' } }).png().toFile(path.join(directory, 'tall.png'));
  await save({ game: 'breaker', images: { base: 'base.png', reward: 'tall.png' } });
  await build(file, { warn: message => warnings.push(message) });
  assert.match(warnings[0], /縦横比/);

  await save({ game: 'blocks', images: { base: 'base.png', rewards: ['reward.png', 'tall.png', 'base.png'] }, settings: { lines: 2 },
    consent: '18歳以上の方のみ遊べます。', allowSave: true, linkPreview: false });
  const staged = await build(file);
  const stagedManifest = JSON.parse(await readFile(path.join(staged, 'game.json')));
  assert.equal(stagedManifest.games[0].stages.length, 3);
  assert.equal(stagedManifest.consent.text, '18歳以上の方のみ遊べます。');
  // A rebuild keeps the distribution's ID. Only a changed consent text is asked again.
  assert.equal(stagedManifest.id, JSON.parse(original).id);
  assert.notEqual(stagedManifest.consentKey, JSON.parse(original).consentKey);
  // Later steps of one changing picture start from the previous reward, which stays encrypted.
  assert.deepEqual(stagedManifest.games[0].stages.map(stage => stage.base), ['images/blocks-s1.webp', undefined, undefined]);
  assert.deepEqual(await readdir(path.join(staged, 'images')), ['blocks-ambient.webp', 'blocks-s1.webp', 'blocks-thumb.webp']);
  assert.deepEqual((await readdir(path.join(staged, 'rewards'))).filter(name => name.endsWith('-full.zip')), ['blocks-s1-full.zip', 'blocks-s2-full.zip', 'blocks-s3-full.zip']);
  assert.equal((await readdir(path.join(staged, 'rewards'))).length, 9);
  assert.ok(!(await readdir(staged)).some(name => name === 'card.jpg' || name === 'icon.png'));
  assert.ok(!(await readFile(path.join(staged, 'index.html'), 'utf8')).includes('og:image'));
  await save({ game: 'blocks', images: { base: 'base.png', reward: 'reward.png', rewards: ['reward.png'] } });
  await assert.rejects(readConfig(file), /どちらか一方/);
});

test('one distribution holds several games, each with its own stages, images, and difficulty', async t => {
  const { directory, file, save } = await project(t);
  await sharp({ create: { width: 104, height: 138, channels: 3, background: '#445566' } }).png().toFile(path.join(directory, 'tall.png'));
  const mask = [[.1, .1], [.9, .1], [.8, .9], [.1, .8]];
  const question = text => ({ text, choices: ['A', 'B'], answer: 0 });
  const collection = {
    images: undefined,
    title: '夜の温室コレクション',
    baseColor: '#009FB7',
    showGallery: true,
    galleryPosition: 'bottom',
    showProgressBadges: true,
    announcementPosition: 'bottom',
    announcements: [
      { title: '公開', date: '2026-11-20', text: 'コレクションを公開しました。' },
      { title: '追加', date: '2026-11-30', text: '[案内](https://example.com/about)' },
    ],
    illustrationCopyright: 'イラスト © 2026 共通表示例',
    url: 'https://example.com/play',
    shareText: '遊んでみてください',
    games: [
      { game: 'blocks', title: '月灯りのピース', stageSelect: 'free', settings: { lines: 2, speedMs: 900 }, stages: [
        { base: 'base.png', reward: 'reward.png' },
        { base: 'tall.png', reward: 'tall.png', settings: { lines: 4 } },
      ] },
      { id: 'border', game: 'territory', stages: [
        { base: 'base.png', reward: 'reward.png', settings: { mask } },
        { reward: 'base.png', settings: { mask, hazards: 4 } },
      ] },
      { game: 'quiz', baseColor: '#BA0075', questionSets: { first: ['一', '二', '三', '四'].map(question), last: [question('五')] },
        settings: { questionSet: 'first', count: 2 }, stages: [
        { base: 'base.png', reward: 'reward.png' },
        { base: 'tall.png', reward: 'tall.png' },
        { base: 'base.png', reward: 'reward.png', settings: { questionSet: 'last', count: 1 } },
      ] },
      { id: 'fleet', game: 'shooter', enemyPack: 'flat', illustrationCopyright: 'イラスト © 2026 ゲーム別表示例',
        images: { base: 'base.png', reward: 'reward.png' } },
    ],
  };
  await save(collection);
  assert.deepEqual(await maskPreview(file), ['mask-preview-border-1.png', 'mask-preview-border-2.png'].map(name => path.join(directory, name)));
  assert.deepEqual(await maskPreview(file, { game: 'border', stage: 2 }), [path.join(directory, 'mask-preview-border-2.png')]);
  await assert.rejects(maskPreview(file, { game: 'blocks' }), /合う陣取り/);
  const output = await build(file);
  const manifest = JSON.parse(await readFile(path.join(output, 'game.json')));
  assert.equal(manifest.menu, true);
  assert.equal(manifest.title, '夜の温室コレクション');
  assert.equal(manifest.distributionVersion, (await readFile(path.join(root, 'distribution-version.txt'), 'utf8')).trim());
  assert.equal(manifest.baseColor, collection.baseColor);
  assert.equal(manifest.showGallery, true);
  assert.equal(manifest.galleryPosition, 'bottom');
  assert.equal(manifest.showProgressBadges, true);
  assert.equal(manifest.announcementPosition, 'bottom');
  assert.deepEqual(manifest.announcements, [...collection.announcements].reverse());
  assert.deepEqual(manifest.games.map(game => game.id), ['blocks', 'border', 'quiz', 'fleet']);
  const [blocks, border, quiz, fleet] = manifest.games;
  assert.equal(blocks.illustrationCopyright, collection.illustrationCopyright);
  assert.equal(fleet.illustrationCopyright, collection.games[3].illustrationCopyright);
  assert.equal(blocks.stageSelect, 'free');
  assert.deepEqual(blocks.stages.map(stage => [stage.settings.lines, stage.settings.speedMs, stage.regions.length]), [[2, 900, 2], [4, 900, 4]]);
  // Each stage is sized from its own base image.
  assert.ok(blocks.stages[0].width > blocks.stages[0].height && blocks.stages[1].width < blocks.stages[1].height);
  assert.deepEqual(border.stages.map(stage => [stage.base, stage.settings.hazards]), [['images/border-s1.webp', 2], [undefined, 4]]);
  assert.deepEqual(quiz.stages.map(stage => stage.settings.questions.map(entry => entry.text)), [['一', '二', '三', '四'], ['一', '二', '三', '四'], ['五']]);
  assert.equal(quiz.stages[0].quizBank, quiz.stages[1].quizBank);
  assert.notEqual(quiz.stages[0].quizBank, quiz.stages[2].quizBank);
  assert.equal(fleet.shareText, '遊んでみてください');
  assert.deepEqual((await readdir(path.join(output, 'enemies'))).sort(), ['flat', 'tide']);
  const rewards = await readdir(path.join(output, 'rewards'));
  assert.equal(rewards.filter(name => name.endsWith('-full.zip')).length, 8);
  assert.ok(rewards.includes('blocks-s2-part-3.zip') && rewards.includes('fleet-s1-part-47.zip'));
  // The top page lists the games, and each game has a page of its own to link to.
  const top = await readFile(path.join(output, 'index.html'), 'utf8');
  assert.ok(top.includes('data-game=""') && top.includes('<title>夜の温室コレクション</title>') && top.includes('src="./app.js"'));
  assert.ok(top.includes('data-theme="tide" data-custom-color style="--base-color: #009FB7"'));
  assert.ok(top.includes('name="theme-color" content="#009FB7"'));
  for (const game of manifest.games) {
    const html = await readFile(path.join(output, game.id, 'index.html'), 'utf8');
    assert.ok(html.includes(`data-game="${game.id}"`) && html.includes('src="../app.js"') && html.includes('href="../icon.png"'));
    const color = game.id === 'quiz' ? '#BA0075' : '#009FB7';
    assert.ok(html.includes(`data-theme="tide" data-custom-color style="--base-color: ${color}"`));
    assert.ok(html.includes(`name="theme-color" content="${color}"`));
    assert.ok(html.includes(`content="https://example.com/play/${game.id}/card.jpg"`));
    assert.ok(!html.includes('{{'));
    assert.deepEqual(await sharp(path.join(output, game.id, 'card.jpg')).metadata().then(({ width, height }) => [width, height]), [1200, 630]);
  }

  const broken = async (change, pattern) => {
    const games = structuredClone(collection.games);
    change(games);
    await save({ ...collection, games });
    await assert.rejects(readConfig(file), pattern);
  };
  await broken(games => { games[1].stageSelect = 'free'; }, /全ステージに base/);
  await broken(games => { games[3].game = 'blocks'; delete games[3].id; }, /重複/);
  await broken(games => { games[0].stages[1].settings.lines = 0; }, /games\[0\]\.ステージ2: lines/);
  await broken(games => { delete games[1].stages[0].base; }, /最初のステージ/);
  await broken(games => { games[0].id = 'rewards'; }, /id は/);
  await broken(games => { games[0].illustrationCopyright = ''; }, /games\[0\]\.illustrationCopyright/);
  await broken(games => { games[2].stages[2].settings.questionSet = 'missing'; }, /ステージ3: .*questionSets にありません/);
  await broken(games => { games[2].stages[2].settings.questions = [question('六')]; }, /questions と questionSet/);
  await save({ ...collection, game: 'blocks' });
  await assert.rejects(readConfig(file), /どちらか一方/);
});

test('one distribution accepts twenty independently named series and validates top-page options', async t => {
  const { file, save } = await project(t);
  const options = { images: undefined, games: Array.from({ length: 20 }, (_, index) => ({
    id: `puzzle-${index + 1}`, game: 'jigsaw', images: { base: 'base.png', reward: 'reward.png' },
  })) };
  await save(options);
  const { config } = await readConfig(file);
  assert.equal(config.games.length, 20);
  assert.equal(config.showGallery, undefined);
  assert.equal(config.galleryPosition, undefined);
  assert.equal(config.showProgressBadges, undefined);
  assert.equal(config.announcementPosition, undefined);
  assert.equal(config.baseColor, undefined);
  const rejects = async (overrides, pattern) => {
    await save({ ...options, ...overrides });
    await assert.rejects(readConfig(file), pattern);
  };
  await rejects({ games: [...options.games, { ...options.games[0], id: 'puzzle-21' }] }, /1〜20件/);
  await rejects({ showGallery: 'true' }, /showGallery は true または false/);
  await rejects({ galleryPosition: 'middle' }, /galleryPosition は top, bottom/);
  await rejects({ announcementPosition: 'middle' }, /announcementPosition は top, bottom/);
  await rejects({ baseColor: 'cyan' }, /#RRGGBB/);
  const entry = { title: 'お知らせ', date: '2026-11-30', text: '本文' };
  await rejects({ announcements: [{ ...entry, title: 'あ'.repeat(33) }] }, /32文字以内/);
  await rejects({ announcements: [{ ...entry, date: '2026-02-29' }] }, /実在する日付/);
});

test('offline builds produce isolated single HTML files without modifying Cloudflare output', async t => {
  const { directory, file, save } = await project(t);
  const title = '</script><img src=x> お試し';
  const illustrationCopyright = 'イラスト © ' + title;
  const question = { text: title, choices: ['A', 'B', 'C'], answer: 0, imageRegion: [.1, .2, .3, .4] };
  const games = [
    { id: 'exam', game: 'quiz', title, illustrationCopyright, baseColor: '#BA0075', images: { base: 'base.png', rewards: Array(10).fill('reward.png') },
      settings: { count: 1, questions: [question, ...Array.from({ length: 4 }, (_, index) => ({ ...question, text: `追加問題${index + 1}` }))] } },
    { id: 'fleet', game: 'shooter', enemyPack: 'flat', settings: { highlightTiles: [1, 2, 2] }, images: { base: 'base.png', reward: 'reward.png' } },
    { id: 'border', game: 'territory', enemyPack: 'paper', images: { base: 'base.png', reward: 'reward.png' },
      settings: { mask: [[.1, .1], [.9, .1], [.9, .9], [.1, .9]] } },
    { game: 'jigsaw', images: { base: 'base.png', reward: 'reward.png' } },
    { id: 'breaker-top', game: 'breaker', settings: { paddleSide: 'top' }, images: { base: 'base.png', reward: 'reward.png' } },
  ];
  await save({ images: undefined, games, galleryPosition: 'top', announcementPosition: 'top' });
  const online = await build(file);
  const before = await readFile(path.join(online, 'game.json'), 'utf8');
  const offline = await build(file, { offline: true });
  assert.equal(offline, path.join(directory, 'download'));
  assert.deepEqual((await readdir(offline)).sort(), ['game-border.html', 'game-breaker-top.html', 'game-exam.html', 'game-fleet.html', 'game-jigsaw.html']);
  assert.equal(await readFile(path.join(online, 'game.json'), 'utf8'), before);
  const get = async name => {
    const html = await readFile(path.join(offline, `game-${name}.html`), 'utf8');
    assert.doesNotMatch(html, /<script[^>]+src=|<link rel="stylesheet"/);
    assert.doesNotMatch(html, /<img src=x>/);
    return JSON.parse(html.match(/<script id="game-data" type="application\/json">([^\n]+)<\/script>/)[1]);
  };
  const quiz = await get('exam');
  const quizHtml = await readFile(path.join(offline, 'game-exam.html'), 'utf8');
  assert.ok(quizHtml.includes('data-theme="tide" data-custom-color style="--base-color: #BA0075"'));
  assert.equal(quiz.manifest.menu, false);
  assert.equal(quiz.manifest.announcementPosition, 'top');
  assert.equal(quiz.manifest.galleryPosition, 'top');
  assert.equal(quiz.manifest.distributionVersion, JSON.parse(before).distributionVersion);
  assert.equal(quiz.manifest.games.length, 1);
  assert.equal(quiz.manifest.games[0].illustrationCopyright, illustrationCopyright);
  assert.equal(quiz.manifest.games[0].stages.length, 10);
  assert.equal(quiz.manifest.games[0].stages[0].settings.questions.length, 5);
  assert.equal(quiz.manifest.games[0].stages[0].settings.questions[0].text, title);
  assert.deepEqual(quiz.manifest.games[0].stages[0].settings.questions[0].imageRegion, question.imageRegion);
  assert.deepEqual(Object.keys(quiz.assets).sort(), ['images/exam-ambient.webp', 'images/exam-s1.webp']);
  assert.deepEqual(Object.keys(quiz.archives), Array.from({ length: 10 }, (_, i) => `exam-s${i + 1}-full`));
  const id = 'exam-s10-full';
  const reader = new ZipReader(new Uint8ArrayReader(Buffer.from(quiz.archives[id], 'base64')), { useWebWorkers: false });
  try {
    const [entry] = await reader.getEntries();
    assert.equal(entry.encrypted, true);
    const password = quiz.seals.map((part, index) => part[id][(id.length + index) % 3]).join('');
    const bytes = await entry.getData(new Uint8ArrayWriter(), { password, checkSignature: true });
    assert.equal((await sharp(bytes).metadata()).format, 'webp');
  } finally {
    await reader.close();
  }
  const shooter = await get('fleet');
  assert.equal(shooter.manifest.games[0].illustrationCopyright, undefined);
  assert.deepEqual(shooter.manifest.games[0].stages[0].settings.highlightTiles, [1, 2]);
  assert.equal(Object.keys(shooter.archives).length, 49);
  assert.ok(shooter.assets['enemies/flat/boss.webp']);
  const territory = await get('border');
  assert.equal(Object.keys(territory.archives).length, 49);
  assert.ok(territory.archives['border-s1-part-47']);
  const enemyAsset = 'enemies/paper/boss.webp';
  assert.equal(territory.assets[enemyAsset], await readFile(path.join(online, enemyAsset), 'base64'));
  const jigsaw = await get('jigsaw');
  assert.equal(jigsaw.manifest.games[0].title, 'スピードジグソー');
  assert.equal(Object.keys(jigsaw.archives).length, 25);
  assert.ok(jigsaw.archives['jigsaw-s1-part-23']);
  const upsideDown = await get('breaker-top');
  assert.equal(upsideDown.manifest.games[0].stages[0].settings.paddleSide, 'top');
  assert.equal(Object.keys(upsideDown.archives).length, 49);
  games[0].images.rewards.push('reward.png');
  await save({ images: undefined, games });
  await assert.rejects(build(file, { offline: true }), /1〜10枚/);
  assert.deepEqual(await get('exam'), quiz);
});

test('the territory mask is drafted from the difference between the two images or from a cut-out', async t => {
  const { directory, file, save } = await project(t);
  const patch = await sharp({ create: { width: 46, height: 60, channels: 3, background: '#ffe14a' } }).png().toBuffer();
  await sharp(path.join(directory, 'base.png')).composite([{ input: patch, left: 60, top: 24 }]).png().toFile(path.join(directory, 'changed.png'));
  await save({ game: 'territory', images: { base: 'base.png', reward: 'changed.png' } });
  assert.deepEqual(await autoMask(file), [path.join(directory, 'mask-preview.png')]);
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

  // With per-stage images, each stage gets its own mask written into its own settings.
  await save({ images: undefined, games: [{ game: 'territory', stages: [
    { base: 'base.png', reward: 'changed.png' },
    { base: 'changed.png', reward: 'base.png', settings: { lives: 5 } },
  ] }] });
  assert.equal((await autoMask(file)).length, 2);
  const drafted = JSON.parse(await readFile(file, 'utf8')).games[0].stages;
  assert.ok(drafted[0].settings.mask.length >= 4 && drafted[1].settings.mask.length >= 4);
  assert.equal(drafted[1].settings.lives, 5);
  await assert.rejects(autoMask(file, path.join(directory, 'cutout.png')), /1つ指定/);
  assert.deepEqual(await autoMask(file, path.join(directory, 'cutout.png'), { stage: 2 }), [path.join(directory, 'mask-preview-territory-2.png')]);
  const [, cut] = JSON.parse(await readFile(file, 'utf8')).games[0].stages;
  assert.ok(Math.abs(inside(cut.settings.mask)[1] - 40 / 138) < .04);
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
