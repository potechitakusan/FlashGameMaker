import assert from 'node:assert/strict';
import test from 'node:test';
import { vowelDeck, wordBank } from '../src/vowels.js';
import { colorQuestion, colorPoints } from '../src/color-code.js';
import { sortDeal, sortSolution, poured, fullColor, pourBlockReason } from '../src/color-sort.js';
import { sumDeck } from '../src/sum-tap.js';
import { laserDeal, laserTrace } from '../src/laser-mirror.js';
import { jewelGroup, dropJewels } from '../src/jewel-pop.js';
import { rippleRound, rippleStep, fireRipple, fireBlast, blastRadius, field } from '../src/ripple-chain.js';
import { rotationGroup } from '../src/rotate-tiles.js';

function seeded(t) {
  let seed = 372;
  t.mock.method(Math, 'random', () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32));
}

test('vowel decks preserve ordering, duplicate vowels and distinguishable word masks', t => {
  seeded(t);
  assert.deepEqual(wordBank.map(group => group.length), [25, 25, 25, 25, 25]);
  const englishCards = vowelDeck(true, 2, 25).flat();
  assert.equal(new Set(englishCards.map(c => c.word)).size, 125);
  for (const card of englishCards) assert.match(card.gloss, /[ぁ-んァ-ヶ一-龯]/);
  const masks = wordBank.flat().map(word => {
    assert.match(word, /^[^aeiou][a-z]{2,5}$/);
    return word.replace(/[aeiou]/, '_');
  });
  assert.equal(new Set(masks).size, masks.length);
  for (const english of [true, false]) for (const level of [1, 2, 3]) {
    let hasTie = false;
    const deck = vowelDeck(english, level, english || level === 2 ? 20 : 30);
    const signatures = deck.map(cards => cards.map(c => c.word).sort().join(','));
    assert.equal(new Set(signatures).size, deck.length);
    assert.equal(deck.length, english || level === 2 ? 20 : level === 1 ? 13 : 30);
    if (english) assert.equal(new Set(deck.flat().map(c => c.word)).size, 5 * deck.length);
    for (const cards of deck) {
      assert.equal(cards.length, 5);
      assert.ok(cards.every(c => /^[aeiou]$/.test(c.vowel)));
      const distinct = new Set(cards.map(c => c.vowel)).size;
      if (level < 3) assert.equal(distinct, 5);
      if (distinct < 5) hasTie = true;
    }
    if (level === 3) assert.ok(hasTie);
  }
});

test('RGB targets are distinct across the stage, fixed components are exact and adjustable values are reachable', t => {
  seeded(t);
  for (const level of [1, 2, 3]) for (let turn = 0; turn < 100; turn++) {
    const targets = new Set();
    for (const special of [0, 1, 2]) {
      const { target, enabled, guess } = colorQuestion(level, special);
      assert.equal(enabled.filter(Boolean).length, Math.min(level, 2));
      for (const [i, value] of target.entries()) {
        if (enabled[i]) assert.ok(value >= 17 && value <= 238 && value % 17 === 0);
        else {
          assert.equal(value, guess[i]);
          assert.ok((level === 3 ? [64, 128, 192] : [0, 255]).includes(value));
        }
      }
      assert.equal(colorPoints(level, guess, guess), level === 1 ? 50 : 100);
      targets.add(target.join(','));
    }
    assert.equal(targets.size, 3);
  }
  assert.equal(colorPoints(1, [0, 17, 34], [0, 17, 51]), 33);
  assert.equal(colorPoints(3, [0, 0, 0], [51, 51, 0]), 0);
});

test('all three sum decks have a legal pair or triple', t => {
  seeded(t);
  for (const level of [1, 2, 3]) for (let i = 0; i < 100; i++) {
    const deck = sumDeck(level);
    assert.equal(new Set(deck.map(q => level === 1 ? [...q.numbers].sort().join(',') : q.target)).size, 8);
    for (const { numbers, target, maxPicks } of deck) {
      assert.ok(numbers.every(n => Number.isInteger(n) && n < target && n !== 0));
      const pair = numbers.some((a, i) => numbers.some((b, j) => j > i && a + b === target));
      const triple = level > 1 && numbers.some((a, i) => numbers.some((b, j) =>
        j > i && numbers.some((c, k) => k > j && a + b + c === target)));
      assert.ok(pair || triple);
      assert.equal(maxPicks, triple ? 3 : 2);
      if (level === 3) assert.ok(numbers.some(n => n < 0));
    }
  }
});

test('generated bottles have legal solutions and pouring preserves the previous board', t => {
  seeded(t);
  for (const level of [1, 2, 3]) for (let i = 0; i < 50; i++) {
    const start = sortDeal(level), saved = structuredClone(start);
    let tubes = start;
    for (const [from, to] of sortSolution(start)) tubes = poured(tubes, from, to);
    assert.deepEqual(start, saved);
    assert.ok(tubes.every(tube => !tube.length || fullColor(tube)));
  }
});

test('laser puzzles require two, three or four rotations and the solution visits every checkpoint', t => {
  seeded(t);
  for (const level of [1, 2, 3]) for (let i = 0; i < 100; i++) {
    const board = laserDeal(level, 1 + i % 4);
    assert.deepEqual([board.cols, board.rows], [4, 6]);
    assert.deepEqual(laserTrace(board, board.mirrors).path[0], { i: board.start, incoming: null, dir: 0 });
    assert.equal(laserTrace(board, board.mirrors).won, false);
    const solved = laserTrace(board, board.solution);
    assert.equal(solved.won, true);
    const positions = Object.keys(board.mirrors);
    let shortest = Infinity;
    for (let mask = 0; mask < 2 ** positions.length; mask++) {
      const flipped = positions.filter((_, bit) => mask & (1 << bit));
      if (flipped.length >= shortest) continue;
      const mirrors = { ...board.mirrors };
      for (const i of flipped) mirrors[i] = mirrors[i] === '/' ? '\\' : '/';
      if (laserTrace(board, mirrors).won) shortest = flipped.length;
    }
    assert.equal(shortest, level + 1);
    assert.equal(board.stones.length, level === 1 ? 2 : 3);
    assert.equal(board.stars.length, level === 1 ? 0 : 2);
    assert.equal(board.warps.length, level === 3 ? 2 : 0);
    for (const gate of board.warps) {
      assert.ok(solved.path.some(step => step.i === gate));
      assert.ok(![board.start, board.goal, ...board.stones, ...board.stars].includes(gate));
      assert.equal(board.mirrors[gate], undefined);
    }
  }
});

test('either warp gate preserves the beam heading and draws only the connected half-rays', () => {
  const base = { cols: 4, rows: 6, start: 8, stones: [], stars: [] };
  for (const [dir, entry, exit, goal, mirrors] of [
    [0, 9, 16, 17, {}],
    [1, 13, 2, 6, { 9: '\\' }],
    [2, 13, 6, 5, { 10: '\\', 14: '/' }],
    [3, 5, 18, 14, { 9: '/' }],
  ]) {
    for (const warps of [[entry, exit], [exit, entry]]) {
      const board = { ...base, goal, warps };
      const trace = laserTrace(board, mirrors);
      assert.equal(trace.won, true);
      assert.deepEqual(trace.path.slice(-3), [
        { i: entry, incoming: (dir + 2) % 4, dir: null },
        { i: exit, incoming: null, dir },
        { i: goal, incoming: (dir + 2) % 4, dir: null },
      ]);
      assert.equal(laserTrace({ ...board, stars: [23] }, mirrors).won, false);
    }
  }
  assert.equal(laserTrace({ ...base, goal: 9, warps: [1, 16] }, {}).won, false);
  assert.equal(laserTrace({ ...base, goal: 18, warps: [9, 16], stones: [17] }, {}).won, false);
  const back = laserTrace({ ...base, start: 0, goal: 23, warps: [1, 8] }, { 9: '\\', 17: '/', 16: '\\' });
  assert.equal(back.won, false);
  assert.deepEqual(back.path.slice(-2), [{ i: 8, incoming: 1, dir: null }, { i: 1, incoming: null, dir: 3 }]);
});

test('jewels cannot connect across rows and drop in their original order', () => {
  const board = Array(48).fill(null);
  for (const [i, c] of [[0, 2], [6, 1], [12, 1], [5, 1], [18, 0]]) board[i] = c;
  const group = jewelGroup(board, 6);
  assert.deepEqual(group, [6, 12]);
  dropJewels(board, group);
  assert.equal(board[42], 0);
  assert.equal(board[36], 2);
  assert.equal(board[47], 1);
});

test('ripple shots are limited; a triggered bubble emits only once and can reach another', () => {
  const state = rippleRound(3);
  state.orbs = [10, 50].map(x => ({ x, y: 10, vx: 0, vy: 0, alive: true, hue: 1 }));
  assert.ok(fireRipple(state, 1, 10));
  assert.equal(fireRipple(state, 1, 10), false);
  for (let i = 0; i < 100; i++) rippleStep(state, .03);
  assert.equal(state.hits, 2);
  assert.equal(state.waves.length, 0);
});

test('all levels share bubble and ripple speeds and allow one ripple followed by ten blasts', t => {
  seeded(t);
  const limit = 10;
  for (const [level, goal] of [[1, 10], [2, 18], [3, 22]]) {
    const state = rippleRound(level);
    assert.equal(state.orbs.length, 24);
    assert.equal(state.goal, goal);
    assert.ok(state.orbs.every(orb => {
      const speed = Math.hypot(orb.vx, orb.vy);
      return speed >= 46 * .8 && speed <= 46 * 1.2;
    }));
    state.orbs = [];
    assert.equal(fireBlast(state, 50, 80), false);
    assert.ok(fireRipple(state, 10, 10));
    assert.equal(state.blastsLeft, limit);
    assert.equal(fireRipple(state, 20, 20), false);
    for (let i = 0; i < limit; i++) assert.ok(fireBlast(state, i, 0));
    assert.equal(fireBlast(state, 0, 0), false);
    assert.equal(state.blastsLeft, 0);
    assert.equal(state.blasts.length, limit);
    rippleStep(state, .235);
    assert.equal(state.waves[0].radius, 29.5);
    rippleStep(state, .235);
    assert.equal(state.waves[0].radius, 59);
    rippleStep(state, .62);
    assert.equal(state.waves.length, 0);
    assert.equal(state.blasts.length, 0);
    assert.equal(fireRipple(state, 10, 10), false);
  }
});

test('a blast redirects only nearby live bubbles and leaves the existing ripple and score alone', () => {
  const state = rippleRound(3), cx = field.width / 2, cy = field.height / 2;
  const orb = (dx, dy, alive = true) => ({ x: cx + dx, y: cy + dy, vx: -24, vy: 0, alive });
  state.orbs = [orb(20, 0), orb(0, -20), orb(blastRadius + 1, 0), orb(0, 0), orb(1, 0, false)];
  const before = structuredClone(state.orbs);
  assert.ok(Math.abs(Math.PI * blastRadius ** 2 / (field.width * field.height) - .4) < 1e-9);
  assert.ok(fireRipple(state, 5, 5));
  assert.equal(fireBlast(state, cx, cy), true);
  assert.ok(state.orbs[0].vx > 0 && state.orbs[1].vy < 0 && state.orbs[3].vx < 0);
  for (const i of [2, 4]) assert.deepEqual(state.orbs[i], before[i]);
  assert.equal(state.blastsLeft, 9);
  rippleStep(state, .05);
  assert.ok(state.orbs[0].x > before[0].x + 24 * .05);
  assert.equal(state.hits, 0);
  assert.equal(state.waves.length, 1);
  assert.equal(state.orbs.filter(o => o.alive).length, 4);
  for (let frame = 0; frame < 200; frame++) rippleStep(state, .03);
  assert.equal(state.blasts.length, 0);
  assert.ok(state.orbs.every(o => o.x >= 7 && o.x <= field.width - 7 && o.y >= 7 && o.y <= field.height - 7));
  assert.equal(fireRipple(state, cx, cy), false);
});

test('a blast can steer a bubble into the active chain but cannot revive an expired ripple', () => {
  const state = rippleRound(1);
  state.orbs = [{ x: 200, y: 160, vx: 46, vy: 0, alive: true, hue: 1 }];
  fireRipple(state, 130, 160);
  for (let i = 0; i < 12; i++) rippleStep(state, 1 / 30);
  const unassisted = structuredClone(state);
  assert.ok(fireBlast(state, 250, 160));
  for (let i = 0; i < 60; i++) {
    rippleStep(state, 1 / 30);
    rippleStep(unassisted, 1 / 30);
  }
  assert.equal(state.hits, 1);
  assert.equal(unassisted.hits, 0);
  assert.equal(fireBlast(unassisted, 250, 160), false);
  assert.equal(unassisted.blastsLeft, 10);
});

test('only orthogonally connected groups of four or more unlocked, upright pieces lock', () => {
  const angles = [0, 0, 1, 0, 1, 1, 0, 2, 0];
  assert.deepEqual(rotationGroup(angles, new Set(), 3, 0).sort((a, b) => a - b), [0, 1, 3, 6]);
  assert.deepEqual(rotationGroup(angles, new Set(), 3, 8), []);
  assert.deepEqual(rotationGroup(angles, new Set([3]), 3, 0), []);
  assert.deepEqual(rotationGroup(angles, new Set([0]), 3, 0), []);
  assert.deepEqual(rotationGroup([1, 0, 0, 0, 1, 1, 0, 1, 1], new Set(), 3, 2), []);
  assert.equal(rotationGroup(Array(6).fill(0), new Set(), 3, 4).length, 6);
});

test('bottle destination hints and actual pours agree, including partial transfer into the last slot', () => {
  const tubes = [[0, 1, 1], [], [0, 1, 0, 1], [2, 0], [0, 0, 1]];
  assert.equal(pourBlockReason(tubes, 0, 2), 'full');
  assert.equal(pourBlockReason(tubes, 0, 3), 'color');
  assert.equal(pourBlockReason(tubes, 1, 3), 'empty');
  assert.equal(pourBlockReason(tubes, 0, 0), 'same');
  for (const from of tubes.keys()) for (const to of tubes.keys()) {
    assert.equal(pourBlockReason(tubes, from, to) === null, Boolean(poured(tubes, from, to)));
  }
  assert.deepEqual(poured(tubes, 0, 4)[0], [0, 1]);
});
