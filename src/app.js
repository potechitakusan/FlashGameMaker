import { games } from './catalog.js';
import { isMuted, setMuted, sfx } from './sound.js';
import { button, el, getPalette } from './ui.js';
import { openReward } from './vault.js';

const app = document.querySelector('#app');
const config = await fetch('./game.json').then(response => {
  if (!response.ok) throw new Error('ゲーム設定を読み込めませんでした。');
  return response.json();
}).catch(error => {
  app.replaceChildren(el('p', 'boot', error.message));
  app.removeAttribute('aria-busy');
  return null;
});

if (config) await run(config);

// Cookies are scoped to this game's folder, so games published side by side keep separate records.
function cookiePath() { return location.pathname.replace(/[^/]*$/, ''); }
function readCookie(name) {
  return document.cookie.split('; ').find(entry => entry.startsWith(`${name}=`))?.slice(name.length + 1);
}
function writeCookie(name, value) {
  document.cookie = `${name}=${value}; Max-Age=31536000; Path=${cookiePath()}; SameSite=Lax`;
}

async function run(config) {
  const { game, title, theme, width, height, author, links = [], stages, consent, key } = config;
  const description = games[game];
  const { mount } = await import(`./${game}.js`).catch(error => {
    console.error(error);
    return {};
  });
  if (!mount) {
    app.replaceChildren(el('p', 'boot', 'ゲーム本体を読み込めませんでした。'));
    app.removeAttribute('aria-busy');
    return;
  }
  document.documentElement.dataset.theme = theme;
  document.title = title;
  if (config.sound === false) setMuted(true);
  if (!config.allowSave) {
    document.documentElement.classList.add('no-save');
    app.addEventListener('contextmenu', event => { if (event.target.closest('img, canvas')) event.preventDefault(); });
    app.addEventListener('dragstart', event => { if (event.target.closest('img')) event.preventDefault(); });
  }

  const header = el('header', 'masthead');
  const mark = el('div', 'mark');
  const icon = el('span', 'mark-icon', theme === 'ribbon' ? '♡' : description.icon);
  icon.setAttribute('aria-hidden', 'true');
  const markText = el('div', 'mark-text');
  const markTitle = el('div', 'mark-title');
  markText.append(el('div', 'game-label', description.english), markTitle);
  mark.append(icon, markText);
  const tools = el('div', 'masthead-tools');
  const soundButton = button('top-action', '♪', () => {
    setMuted(!isMuted());
    showSound();
    sfx('tap');
  });
  function showSound() {
    soundButton.classList.toggle('off', isMuted());
    soundButton.setAttribute('aria-pressed', String(!isMuted()));
  }
  soundButton.setAttribute('aria-label', '効果音');
  soundButton.hidden = config.sound === false;
  showSound();
  const pauseButton = button('top-action', 'Ⅱ');
  pauseButton.setAttribute('aria-label', '一時停止');
  pauseButton.hidden = true;
  tools.append(soundButton, pauseButton);
  header.append(mark, tools);

  const stage = el('div', 'stage');
  const dialog = el('dialog', 'pause');
  const actions = el('form');
  actions.method = 'dialog';
  actions.append(el('span', 'eyebrow', 'PAUSE'), el('h2', '', '一時停止'), el('p', 'hint', description.rules),
    button('primary', '続ける', () => dialog.close()),
    button('secondary', '最初の画面へ', () => {
      dialog.close();
      showStart();
    }));
  dialog.append(actions);

  const viewer = el('dialog', 'viewer');
  const viewerImage = el('img');
  const viewerClose = button('top-action viewer-close', '×');
  viewerClose.setAttribute('aria-label', '拡大表示を閉じる');
  viewer.append(viewerImage, viewerClose);
  viewer.addEventListener('click', () => viewer.close());
  function zoom(image) {
    viewerImage.src = image.src;
    viewerImage.alt = image.alt;
    viewer.showModal();
  }

  app.replaceChildren(header, stage, dialog, viewer);
  app.removeAttribute('aria-busy');

  let round;
  let pause;
  // level counts from 0. Level n starts from the reward of level n - 1 and unlocks reward n + 1.
  let cleared = Math.min(stages, Math.max(0, Number.parseInt(readCookie(`fgm_stage_${key}`), 10) || 0));
  let level = Math.min(cleared, stages - 1);
  let currentBase = './base.webp';
  const pictures = new Map();
  // Finished rewards stay open for the visit: a later level uses the previous reward as its starting picture.
  function picture(number) {
    if (!number) return Promise.resolve('./base.webp');
    if (!pictures.has(number)) {
      pictures.set(number, openReward(`s${number}-full`).then(blob => URL.createObjectURL(blob)).catch(error => {
        pictures.delete(number);
        throw error;
      }));
    }
    return pictures.get(number);
  }

  const pointers = new Set();
  let pendingResult;
  let resultTimer;
  stage.addEventListener('pointerdown', event => {
    clearTimeout(resultTimer);
    pointers.add(event.pointerId);
  }, { capture: true });
  function flushResult() {
    clearTimeout(resultTimer);
    if (pointers.size || !pendingResult) return;
    // Keep the old controls in place until the touch that ended the game is released.
    resultTimer = setTimeout(() => {
      const show = pendingResult;
      pendingResult = null;
      show();
    }, 90);
  }
  for (const type of ['pointerup', 'pointercancel']) document.addEventListener(type, event => {
    pointers.delete(event.pointerId);
    flushResult();
  }, { capture: true });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return;
    pointers.clear();
    flushResult();
  });
  function stop() {
    round?.abort();
    round = null;
    pause = null;
    pauseButton.hidden = true;
  }
  pauseButton.addEventListener('click', () => {
    pause?.(true);
    dialog.showModal();
  });
  dialog.addEventListener('close', () => pause?.(false));

  function screen(name, ...children) {
    stage.dataset.screen = name;
    markTitle.textContent = name !== 'play' ? description.name : stages > 1 ? `${title}　${level + 1}/${stages}` : title;
    stage.replaceChildren(...children.filter(Boolean));
    window.scrollTo(0, 0);
  }

  function hero(source) {
    const figure = el('figure', 'hero');
    const frame = el('div', 'illustration hero-frame');
    const image = baseImage(width, height, source);
    let shown = image;
    const zoomButton = button('zoom', '⤢', () => zoom(shown));
    zoomButton.setAttribute('aria-label', '画像を拡大');
    frame.append(image, zoomButton);
    figure.append(frame);
    return { figure, frame, image, zoomButton, show: value => { shown = value; } };
  }

  function credits() {
    const safe = url => typeof url === 'string' && /^https?:\/\//.test(url);
    const anchor = (className, text, url) => {
      const link = el('a', className, text);
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      return link;
    };
    const entries = links.filter(link => safe(link.url));
    if (!author && !entries.length) return null;
    const footer = el('footer', 'credits');
    if (author) {
      const line = el('p', 'credit-author');
      line.append(el('span', 'micro', 'CREATED BY'), safe(author.url) ? anchor('', author.name, author.url) : el('strong', '', author.name));
      footer.append(line);
    }
    if (entries.length) {
      const row = el('div', 'credit-links');
      row.append(...entries.map(link => anchor('link-chip', link.label, link.url)));
      footer.append(row);
    }
    return footer;
  }

  function shareButton(text, note) {
    const canCopy = window.isSecureContext && navigator.clipboard;
    if (!navigator.share && !canCopy) return null;
    return button('secondary', '共有する', async () => {
      const data = { title, text, url: location.href };
      try {
        if (navigator.share) await navigator.share(data);
        else {
          await navigator.clipboard.writeText(`${text} ${data.url}`);
          note.textContent = 'リンクをコピーしました。';
        }
      } catch (error) {
        if (error.name !== 'AbortError') note.textContent = '共有できませんでした。';
      }
    });
  }

  // Nothing from the game, not even its picture, is shown until the player has agreed once.
  function showConsent() {
    const box = el('section', 'consent');
    const note = el('p', 'hint');
    note.setAttribute('role', 'status');
    box.append(el('span', 'eyebrow', 'BEFORE YOU PLAY'), el('h1', '', title), el('p', 'consent-text', consent.text),
      button('primary', consent.button, () => {
        writeCookie(`fgm_ok_${key}`, '1');
        sfx('tap');
        enter();
      }),
      button('secondary', '同意しない', () => { note.textContent = '同意いただけない場合は遊べません。このページを閉じてください。'; }), note);
    screen('consent', box);
  }

  function enter() {
    const ambient = el('div', 'ambient');
    ambient.setAttribute('aria-hidden', 'true');
    document.body.prepend(ambient);
    showStart();
  }

  function showStart() {
    stop();
    const intro = el('div', 'intro');
    intro.append(el('h1', '', title), el('p', '', description.rules));
    const art = hero('./base.webp');
    art.frame.append(el('span', 'badge', 'クリアで絵が変わる'));
    const begin = button('primary', '', async () => {
      sfx('start');
      begin.disabled = true;
      await play();
      begin.disabled = false;
    });
    const note = el('p', 'hint');
    note.setAttribute('role', 'status');
    let picker;
    const chips = [];
    async function choose(index) {
      level = index;
      chips.forEach((chip, i) => chip.setAttribute('aria-pressed', String(i === level)));
      begin.textContent = stages > 1 ? `ステージ ${level + 1} をはじめる` : 'ゲームをはじめる';
      note.textContent = '';
      try {
        const source = await picture(level);
        if (level === index) art.image.src = source;
      } catch {
        if (level === index) note.textContent = 'ステージの絵を開けませんでした。もう一度選んでください。';
      }
    }
    if (stages > 1) {
      picker = el('div', 'stage-picker');
      picker.setAttribute('role', 'group');
      picker.setAttribute('aria-label', 'ステージ選択');
      for (let index = 0; index < stages; index++) {
        const open = index <= cleared;
        const chip = button('stage-chip', undefined, () => choose(index));
        chip.append(el('small', '', index < cleared ? 'CLEAR' : open ? 'STAGE' : 'LOCK'), el('b', '', String(index + 1)));
        chip.setAttribute('aria-label', `ステージ ${index + 1}${index < cleared ? '（クリア済み）' : open ? '' : '（未開放）'}`);
        chip.disabled = !open;
        chips.push(chip);
        picker.append(chip);
      }
    }
    screen('start', intro, art.figure, picker, note, begin, credits());
    void choose(Math.min(level, cleared, stages - 1));
  }

  async function play() {
    stop();
    const controller = new AbortController();
    round = controller;
    const signal = controller.signal;
    try {
      currentBase = await picture(level);
    } catch {
      if (round === controller) showStart();
      return;
    }
    if (round !== controller) return;
    const status = el('div', 'hud');
    const area = el('div', 'play-area');
    screen('play', status, area);
    pauseButton.hidden = false;
    let paused = false;
    const isRunning = () => !paused && !document.hidden && !signal.aborted;
    const vault = parts(signal, level + 1);
    const setPaused = mount({ config, area, status, signal, isRunning, palette: getPalette(), level, baseUrl: currentBase,
      makeGallery: () => gallery(config, vault, signal, currentBase), openPart: vault, finish });
    pause = value => {
      paused = value;
      setPaused?.(value);
    };
  }

  function finish(won, score) {
    if (!pointers.size) return showEnd(won, score);
    stop();
    pendingResult = () => showEnd(won, score);
  }

  function showEnd(won, score) {
    stop();
    const controller = new AbortController();
    round = controller;
    const signal = controller.signal;
    if (won && level + 1 > cleared) {
      cleared = level + 1;
      writeCookie(`fgm_stage_${key}`, String(cleared));
    }
    const last = level + 1 >= stages;
    const head = el('div', 'result-head');
    const label = !won ? 'TRY AGAIN' : stages > 1 ? `STAGE ${level + 1} / ${stages} CLEAR` : 'STAGE CLEAR';
    head.append(el('span', 'eyebrow', label), el('h1', '', !won ? 'あと少し！' : stages > 1 && last ? 'コンプリート！' : 'クリア！'), el('p', '', score));
    const art = hero(currentBase);
    const message = el('p', 'hint');
    message.setAttribute('role', 'status');
    const retry = button('secondary', '報酬画像を読み直す', load);
    retry.hidden = true;
    const compare = el('div', 'compare');
    compare.hidden = true;
    const again = className => button(className, 'もう一度遊ぶ', () => {
      sfx('start');
      void play();
    });
    const forward = won && !last ? button('primary', '次のステージへ', () => {
      sfx('start');
      level++;
      void play();
    }) : again('primary');
    const save = el('a', 'secondary save', '画像を保存');
    save.hidden = true;
    const row = el('div', 'action-row');
    const share = shareButton(won ? config.shareText ?? `「${title}」をクリアしました！` : `「${title}」に挑戦中です。`, message);
    row.append(...[won && !last ? again('secondary') : null, share, button('secondary', '最初の画面へ', showStart)].filter(Boolean));
    screen(won ? 'clear' : 'over', head, art.figure, compare, message, retry, forward, save, row, credits());
    sfx(won ? 'win' : 'lose');
    if (!won) return;

    const burst = el('div', 'burst');
    burst.setAttribute('aria-hidden', 'true');
    for (let index = 0; index < 14; index++) {
      const spark = el('i');
      spark.style.setProperty('--turn', `${index * 360 / 14 + (index % 2) * 9}deg`);
      spark.style.setProperty('--reach', `${96 + (index * 37) % 70}px`);
      burst.append(spark);
    }
    art.figure.append(burst);
    async function load() {
      retry.hidden = true;
      message.textContent = '報酬画像を開いています…';
      try {
        const url = await picture(level + 1);
        if (signal.aborted) return;
        const reward = el('img', 'reward-layer');
        reward.alt = 'クリア報酬の画像';
        reward.src = url;
        await reward.decode().catch(() => {});
        if (signal.aborted) return;
        art.frame.insertBefore(reward, art.zoomButton);
        art.frame.classList.add('revealed');
        art.show(reward);
        message.textContent = '';
        const choices = [['クリア報酬', true], ['もとの絵', false]].map(([text, after]) => button('segment', text, () => {
          reward.classList.toggle('away', !after);
          art.show(after ? reward : art.image);
          choices.forEach((choice, index) => choice.setAttribute('aria-pressed', String(!index === after)));
        }));
        choices.forEach((choice, index) => choice.setAttribute('aria-pressed', String(!index)));
        compare.append(...choices);
        compare.hidden = false;
        if (config.allowSave) {
          save.href = url;
          save.download = `${title}${stages > 1 ? `-${level + 1}` : ''}.webp`;
          save.hidden = false;
        }
      } catch {
        if (signal.aborted) return;
        message.textContent = '報酬画像を開けませんでした。';
        retry.hidden = false;
      }
    }
    void load();
  }

  if (readCookie(`fgm_ok_${key}`) === '1') enter();
  else showConsent();
}

function baseImage(width, height, source) {
  const image = el('img', 'base');
  image.alt = '基本画像';
  image.src = source;
  image.width = width;
  image.height = height;
  image.draggable = false;
  return image;
}

// Opens the encrypted tiles of one level and releases their object URLs when the round ends.
function parts(signal, number) {
  const urls = [];
  signal.addEventListener('abort', () => urls.forEach(URL.revokeObjectURL), { once: true });
  return async index => {
    const blob = await openReward(`s${number}-part-${index}`, signal);
    if (signal.aborted) return null;
    const url = URL.createObjectURL(blob);
    urls.push(url);
    return url;
  };
}

function gallery({ width, height, regions = [] }, load, signal, source) {
  const element = el('figure', 'gallery');
  const art = el('div', 'art');
  const frame = el('div', 'illustration');
  frame.style.setProperty('--picture-ratio', `${width} / ${height}`);
  frame.append(baseImage(width, height, source));
  art.append(frame);
  const observer = new ResizeObserver(() => {
    frame.style.setProperty('--picture-width', `${Math.min(art.clientWidth, art.clientHeight * width / height)}px`);
  });
  observer.observe(art);
  signal.addEventListener('abort', () => observer.disconnect(), { once: true });
  const footer = el('figcaption', 'gallery-caption');
  const caption = el('span', '', '基本画像');
  const progress = el('span', 'micro', '0%');
  footer.append(caption, progress);
  element.append(art, footer);
  const pending = new Set();
  const failed = new Set();
  const retry = button('secondary', '画像を読み直す', () => [...failed].forEach(reveal));
  retry.hidden = true;
  element.append(retry);

  async function reveal(index) {
    if (pending.has(index) || signal.aborted) return;
    pending.add(index);
    failed.delete(index);
    retry.hidden = !failed.size;
    try {
      const url = await load(index);
      if (!url) return;
      const region = regions[index];
      const tile = el('img', 'piece');
      tile.alt = '';
      tile.draggable = false;
      for (const [key, amount] of Object.entries(region)) {
        const total = key === 'width' || key === 'left' ? width : height;
        tile.style[key] = `${(100 * amount) / total}%`;
      }
      tile.src = url;
      frame.append(tile);
    } catch {
      if (signal.aborted) return;
      pending.delete(index);
      failed.add(index);
      retry.hidden = false;
    }
  }

  return { element, caption, reveal, progress };
}
