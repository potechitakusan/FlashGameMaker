export function el(tag, className = '', text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

export function button(className, text, onClick) {
  const element = el('button', className, text);
  element.type = 'button';
  if (onClick) element.addEventListener('click', onClick);
  return element;
}

export function statRow(parent, labels) {
  const row = el('div', 'stats');
  const values = labels.map(label => {
    const item = el('div', 'stat');
    const value = el('strong');
    item.append(el('span', '', label), value);
    row.append(item);
    return value;
  });
  parent.append(row);
  return (...texts) => values.forEach((element, index) => {
    const text = String(texts[index]);
    if (element.textContent !== text) element.textContent = text;
  });
}

export function boardCard(className, width, height, label, left, right) {
  const card = el('section', 'board-card');
  const canvas = el('canvas', `board ${className}`);
  canvas.width = width;
  canvas.height = height;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', label);
  const caption = el('div', 'board-title micro');
  caption.append(el('span', '', left), el('span', '', right));
  card.append(canvas, caption);
  return { card, canvas, ctx: canvas.getContext('2d') };
}

export function repeatPress(act, repeat, isRunning, signal) {
  let delay;
  let interval;
  const release = () => {
    clearTimeout(delay);
    clearInterval(interval);
  };
  const fire = () => { if (isRunning()) act(); };
  const press = () => {
    release();
    if (!isRunning()) return;
    if (repeat) delay = setTimeout(() => { interval = setInterval(fire, repeat); }, 180);
    fire();
  };
  signal.addEventListener('abort', release, { once: true });
  return { fire, press, release };
}

export function connectTouch(parent, actions, isRunning, signal) {
  const row = el('div', 'control-row');
  const buttons = actions.map(({ icon, label, act, repeat, keys }) => {
    const element = button('touch');
    element.append(el('b', '', icon), el('small', '', label));
    element.setAttribute('aria-label', label);
    const input = repeatPress(act, repeat, isRunning, signal);
    const release = () => {
      input.release();
      element.classList.remove('held');
    };
    element.addEventListener('pointerdown', event => {
      if (!isRunning() || event.button !== 0) return;
      element.setPointerCapture(event.pointerId);
      element.classList.add('held');
      input.press();
    }, { signal });
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) element.addEventListener(event, release, { signal });
    element.addEventListener('click', event => { if (!event.detail) input.fire(); }, { signal });
    document.addEventListener('visibilitychange', release, { signal });
    signal.addEventListener('abort', release, { once: true });
    if (keys) document.addEventListener('keydown', event => {
      if (!keys.includes(event.key) || event.altKey || event.ctrlKey || event.metaKey || document.querySelector('dialog[open]')) return;
      event.preventDefault();
      // A focused touch button would also receive the Space key as a click.
      if (document.activeElement?.classList.contains('touch')) document.activeElement.blur();
      if (!event.repeat || repeat) input.fire();
    }, { signal });
    row.append(element);
    return element;
  });
  parent.append(row);
  return buttons;
}

// Keys held down for analogue movement. Arrow keys and Space stop scrolling the page while a round runs.
export function heldKeys(signal) {
  const held = new Set();
  const clear = () => held.clear();
  document.addEventListener('keydown', event => {
    if (document.querySelector('dialog[open]') || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key.startsWith('Arrow') || event.key === ' ') event.preventDefault();
    held.add(event.key);
  }, { signal });
  document.addEventListener('keyup', event => held.delete(event.key), { signal });
  window.addEventListener('blur', clear, { signal });
  document.addEventListener('visibilitychange', clear, { signal });
  return held;
}

export function loop(step, draw, signal) {
  let handle;
  let last;
  let paused = false;
  function frame(time) {
    if (signal.aborted) return;
    if (!paused && !document.hidden && last !== undefined) step(Math.min((time - last) / 1000, 0.05));
    last = time;
    if (signal.aborted) return;
    draw();
    handle = requestAnimationFrame(frame);
  }
  handle = requestAnimationFrame(frame);
  signal.addEventListener('abort', () => cancelAnimationFrame(handle), { once: true });
  return value => { paused = value; last = undefined; };
}

export function getPalette() {
  const css = getComputedStyle(document.documentElement);
  const color = name => css.getPropertyValue(`--${name}`).trim();
  const colors = Object.fromEntries(['field', 'grid', 'field-edge', 'field-text', 'signal', 'danger', 'screen-haze'].map(name => [name, color(name)]));
  return { ...colors, pieces: color('pieces').split(',').map(piece => piece.trim()) };
}
