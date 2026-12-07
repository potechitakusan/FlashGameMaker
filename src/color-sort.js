import { puzzleView, range, shuffled } from './puzzle-ui.js';
import { el } from './ui.js';
import { sfx } from './sound.js';

const symbols = ['◆', '●', '▲', '✦', '⬢', '♥'];
const colorNames = ['ピンク◆', '青●', '黄▲', '紫✦', '緑⬢', '赤♥'];
export const fullColor = tube => tube.length === 4 && tube.every(c => c === tube[0]);
export function pourBlockReason(tubes, from, to) {
  const src = tubes[from], dst = tubes[to];
  if (!src.length) return 'empty';
  if (from === to) return 'same';
  if (dst.length === 4) return 'full';
  if (dst.length && dst.at(-1) !== src.at(-1)) return 'color';
  return null;
}
export function poured(tubes, from, to) {
  if (pourBlockReason(tubes, from, to)) return null;
  const src = tubes[from], dst = tubes[to], color = src.at(-1);
  let count = 1;
  while (count < src.length && count < 4 - dst.length && src.at(-1 - count) === color) count++;
  return tubes.map((tube, i) => i === from ? tube.slice(0, -count) : i === to ? [...tube, ...src.slice(-count)] : tube);
}
// Discard equivalent bottle permutations. A bounded search keeps generation responsive on phones.
export function sortSolution(start, limit = 3000) {
  const seen = new Set();
  const queue = [{ tubes: start, previous: null }];
  while (queue.length && seen.size < limit) {
    const node = queue.pop(), { tubes } = node;
    if (tubes.every(t => !t.length || fullColor(t))) {
      const moves = [];
      for (let n = node; n.previous; n = n.previous) moves.push(n.move);
      return moves.reverse();
    }
    const key = tubes.map(t => t.join('')).sort().join('/');
    if (seen.has(key)) continue;
    seen.add(key);
    const moves = [];
    for (const [from, src] of tubes.entries()) {
      if (!src.length || fullColor(src)) continue;
      let triedEmpty = false;
      for (const [to, dst] of tubes.entries()) {
        if (!dst.length && (triedEmpty || src.every(c => c === src[0]))) continue;
        const next = poured(tubes, from, to);
        if (!next) continue;
        if (!dst.length) triedEmpty = true;
        moves.push({ tubes: next, move: [from, to], previous: node, priority: Number(Boolean(dst.length)) + Number(fullColor(next[to])) });
      }
    }
    queue.push(...moves.sort((a, b) => a.priority - b.priority));
  }
  return null;
}
export function sortDeal(level) {
  const colors = [3, 4, 6][level - 1];
  for (let i = 0; i < 8; i++) {
    const deck = shuffled(range(colors).flatMap(c => [c, c, c, c]));
    const tubes = [...range(colors).map(n => deck.slice(n * 4, n * 4 + 4)), [], []];
    if (tubes.some(fullColor)) continue;
    if (sortSolution(tubes, 500)) return tubes;
  }
  return [...shuffled(range(colors).map(c => [c, c, c, (c + 1) % colors])), [], []];
}
export function mount(ctx) {
  const { level } = ctx.config.settings;
  const initial = sortDeal(level), colors = initial.length - 2;
  const view = puzzleView(ctx, ['完成ボトル', '手数', 'レベル'], '色水を1本ずつそろえよう');
  view.grid(level === 1 ? 3 : 4, { digits: true });
  view.board.classList.add('tube-board');
  const history = [];
  let tubes = initial, selected = -1, revealed = new Set();
  const cells = tubes.map((_, i) => view.action('', () => select(i), 'tube-control'));
  view.board.append(...cells);
  function cancelSelection() {
    selected = -1;
    paint('選択を解除しました。注ぐボトルを選んでください。');
  }
  const cancel = view.action('選択解除', cancelSelection, 'secondary');
  const undo = view.action('1手戻す', () => {
    tubes = history.pop(); selected = -1; paint('1手戻しました');
  }, 'secondary');
  const reset = view.action('やり直し', () => {
    tubes = initial; history.length = 0; selected = -1; revealed.clear(); view.resetGallery(); paint('同じ配置でやり直します');
  }, 'secondary');
  const actions = el('div', 'control-row');
  actions.append(cancel, undo, reset); view.panel.append(actions);
  function paint(message) {
    const done = tubes.filter(fullColor).length;
    view.progress(Math.floor(24 * done / colors));
    view.stats(done + ' / ' + colors, history.length, level);
    undo.disabled = !history.length;
    cancel.disabled = selected < 0;
    view.prompt.textContent = selected < 0 ? '注ぐボトルを選ぼう' : (selected + 1) + '番から、どこへ注ぐ？';
    cells.forEach((cell, i) => {
      const tube = tubes[i], glass = el('span', 'glass');
      if (tube.length <= 1 || fullColor(tube)) revealed.add(i);
      const layers = tube.map((color, layer) => {
        const hidden = level === 3 && i % 2 === 0 && !layer && !revealed.has(i);
        const stripe = el('span', 'liquid', hidden ? '？' : symbols[color]);
        stripe.dataset.color = hidden ? '' : color;
        return stripe;
      });
      glass.append(...layers);
      const canPour = selected >= 0 && !pourBlockReason(tubes, selected, i);
      const marker = i === selected ? ' 注ぎ元' : canPour ? ' 注げる' : fullColor(tube) ? ' ✓' : '';
      cell.classList.toggle('pour-target', canPour);
      cell.replaceChildren(glass, el('small', 'tube-label', (i + 1) + marker));
      cell.setAttribute('aria-label', 'ボトル' + (i + 1) + marker + '、' + (layers.length ? '下から ' + layers.map(l => l.textContent).join(' ') : '空'));
      cell.setAttribute('aria-pressed', i === selected);
    });
    view.note.textContent = message;
  }
  function select(i) {
    if (selected < 0) {
      if (!tubes[i].length) return paint((i + 1) + '番は空です。色水のあるボトルを選んでください。');
      selected = i;
      const hasTarget = tubes.some((_, to) => !pourBlockReason(tubes, i, to));
      return paint(hasTarget ? '「注げる」をタップ。注ぎ元をもう一度押すと解除できます。'
        : '今は注げる先がありません。注ぎ元をもう一度押して選び直せます。');
    }
    if (i === selected) return cancelSelection();
    const next = poured(tubes, selected, i);
    if (!next) {
      const reason = pourBlockReason(tubes, selected, i);
      const message = reason === 'full' ? (i + 1) + '番は満杯です。'
        : (i + 1) + '番の一番上は' + colorNames[tubes[i].at(-1)] + '、注ぐ色は' + colorNames[tubes[selected].at(-1)] + 'です。';
      return paint('注げません。' + message);
    }
    history.push(tubes); tubes = next; selected = -1; sfx(fullColor(tubes[i]) ? 'reveal' : 'tap');
    if (tubes.every(t => !t.length || fullColor(t))) return ctx.finish(true, history.length + '手ですべての色をそろえました。', { progress: 100, misses: 0 });
    paint('注ぐボトルを選んでください');
  }
  paint('注ぐボトル → 空か同じ色のボトル');
}
