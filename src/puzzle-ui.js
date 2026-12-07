import { button, el, statRow } from './ui.js';

export const range = length => Array.from({ length }, (_, i) => i);
export const randomInt = count => Math.floor(Math.random() * count);
export function shuffled(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function puzzleView(ctx, labels, instruction) {
  const { area, status, config, makeGallery, isRunning, signal } = ctx;
  const layout = el('section', 'puzzle-layout');
  const panel = el('div', 'puzzle-panel');
  const prompt = el('h2', 'puzzle-prompt', instruction);
  const board = el('div', 'puzzle-board');
  const note = el('p', 'puzzle-note');
  note.setAttribute('role', 'status');
  panel.append(prompt, board, note);
  layout.append(panel);
  area.append(layout);
  let gallery;
  let galleryRound;
  signal.addEventListener('abort', () => galleryRound?.abort(), { once: true });
  let order;
  let opened;
  function resetGallery() {
    galleryRound?.abort();
    galleryRound = new AbortController();
    gallery?.element.remove();
    gallery = makeGallery(galleryRound.signal);
    layout.prepend(gallery.element);
    order = shuffled(range(config.regions.length));
    opened = new Set();
  }
  resetGallery();
  function reveal(index) {
    if (opened.has(index)) return;
    opened.add(index);
    void gallery.reveal(index);
    gallery.caption.textContent = '開いたパネル';
    gallery.progress.textContent = opened.size + ' / ' + order.length;
  }
  function progress(count) {
    for (let i = 0; i < Math.min(order.length, Math.floor(count)); i++) reveal(order[i]);
  }
  function key(handler) {
    document.addEventListener('keydown', event => {
      if (!isRunning() || event.altKey || event.metaKey || event.ctrlKey || event.repeat) return;
      handler(event);
    }, { signal });
  }
  // Buttons retain native Enter/Space activation. Arrow keys move between board positions.
  function grid(columns, { digits = false } = {}) {
    board.classList.add('puzzle-grid');
    board.style.setProperty('--cols', columns);
    key(event => {
      const cells = [...board.children];
      const slot = cells.indexOf(document.activeElement);
      if (digits && /^[1-9]$/.test(event.key) && cells[Number(event.key) - 1]) {
        event.preventDefault();
        cells[Number(event.key) - 1].click();
      } else if (event.key.startsWith('Arrow')) {
        const stride = { ArrowRight: 1, ArrowLeft: -1, ArrowUp: -columns, ArrowDown: columns }[event.key];
        if (!stride) return;
        event.preventDefault();
        let index = slot < 0 ? (stride < 0 ? cells.length - 1 : 0) : slot + stride;
        while (cells[index]?.disabled) index += stride;
        cells[index]?.focus();
      }
    });
  }
  function action(label, callback, className = 'puzzle-key') {
    return button(className, label, () => { if (isRunning()) callback(); });
  }
  return { layout, panel, prompt, board, note, stats: statRow(status, labels), reveal, progress, resetGallery, key, grid, action };
}
