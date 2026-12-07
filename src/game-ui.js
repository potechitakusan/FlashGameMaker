import { games } from './catalog.js';
import { isMuted, setMuted, sfx } from './sound.js';
import { button, el, getPalette } from './ui.js';
import { earnedStars, roundSettings } from './round-rules.js';

function externalLink(className, text, href) {
  const link = el('a', className, text);
  link.href = href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

// Keep punctuation that follows a bare URL in the surrounding consent text.
function bareUrl(token) {
  let parentheses = 0;
  let brackets = 0;
  let end = 0;
  for (; end < token.length; end++) {
    const char = token[end];
    if (char === '(') parentheses++;
    if (char === '[') brackets++;
    if (char === ')') parentheses--;
    if (char === ']') brackets--;
    if (parentheses < 0 || brackets < 0) break;
  }
  return token.slice(0, end).replace(/[.,;:!?]+$/, '');
}

export function consentTextParts(text) {
  const pattern = /\[([^\[\]\r\n]+)\]\\?\(((?:[^\s()<>]|\([^\s()<>]*\))+)\)|\bhttps?\\?:\/\/[^\s<>"'\x60、。！？「」『』（）〈〉《》【】]+/giu;
  const parts = [];
  let start = 0;
  for (const match of text.matchAll(pattern)) {
    const [token, label, target] = match;
    const source = target ?? bareUrl(token);
    const url = source.replace(/^(https?)\\:/i, '$1:');
    if (!/^https?:\/\//i.test(url) || (label !== undefined && !label.trim())) continue;
    try {
      const href = new URL(url).href;
      parts.push(text.slice(start, match.index), { label: label?.trim() ?? url, href });
      start = match.index + (target === undefined ? source.length : token.length);
    } catch { /* An invalid address stays as plain text. */ }
  }
  parts.push(text.slice(start));
  return parts;
}

function linkedText(text) {
  return consentTextParts(text).map(part => typeof part === 'string' ? part : externalLink('', part.label, part.href));
}

// localhost and bare IP addresses are shared by every game a player runs on their own machine or network.
function isLocalHost(host) {
  return !host || host === 'localhost' || host.endsWith('.localhost') || host.includes(':') || /^[\d.]+$/.test(host);
}
export async function run(manifest, { at, rootPath, readValue, writeValue, removeValue, loadGame, openReward, offline = false }) {
  const app = document.querySelector('#app');
  const { theme, author, links = [], consent, id, consentKey, distributionVersion, announcements = [] } = manifest;
  // The page names its game. The top page of a distribution with several games names none and lists them.
  const game = manifest.games.find(entry => entry.id === document.documentElement.dataset.game) ?? (manifest.menu ? null : manifest.games[0]);
  const illustrationCopyright = game?.illustrationCopyright;
  const description = game ? games[game.game] : { name: 'ゲーム選択', english: 'GAME SELECT', icon: '☰', rules: '' };
  const title = game ? game.title : manifest.title;
  const stages = game?.stages ?? [];
  const count = stages.length;
  const config = { ...manifest, ...game };
  // Consent is kept once per host name and consent text. On a local address the distribution's own ID is added,
  // because unrelated games share that address. Progress always stays with this distribution's folder.
  const local = isLocalHost(location.hostname);
  const consentCookie = local ? `fgm_ok_${id}_${consentKey}` : `fgm_ok_${consentKey}`;
  const consentPath = local ? rootPath : '/';
  const progressCookie = entry => `fgm_stage_${id}_${entry.id}`;
  const readProgress = entry => (Number.parseInt(readValue(progressCookie(entry)), 10) || 0) & ((1 << entry.stages.length) - 1);
  const recordsKey = game && `fgm_records_${id}_${game.id}`;
  let records = {};
  if (recordsKey) {
    try { records = JSON.parse(decodeURIComponent(readValue(recordsKey))) ?? {}; } catch { /* A damaged record starts fresh. */ }
    if (typeof records !== 'object' || Array.isArray(records)) records = {};
  }
  const { mount } = game ? await loadGame(game.game).catch(error => {
    console.error(error);
    return {};
  }) : {};
  if (game && !mount) {
    app.replaceChildren(el('p', 'boot', 'ゲーム本体を読み込めませんでした。'));
    app.removeAttribute('aria-busy');
    return;
  }
  document.documentElement.dataset.theme = theme;
  if (config.baseColor) {
    document.documentElement.dataset.customColor = '';
    document.documentElement.style.setProperty('--base-color', config.baseColor);
  }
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
  const ambient = el('div', 'ambient');
  ambient.setAttribute('aria-hidden', 'true');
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
  const viewerCopyright = el('p', 'illustration-copyright viewer-copyright');
  viewer.append(viewerImage, viewerCopyright, viewerClose);
  viewer.addEventListener('click', event => { if (!event.defaultPrevented) viewer.close(); });
  function zoom(image, copyright = illustrationCopyright) {
    viewerImage.src = image.src;
    viewerImage.alt = image.alt;
    viewerCopyright.textContent = copyright ?? '';
    viewerCopyright.hidden = !copyright;
    viewer.showModal();
  }

  const consentControls = consentFooter();
  app.replaceChildren(header, stage, consentControls, dialog, viewer);
  app.removeAttribute('aria-busy');

  let round;
  let pause;
  let gallerySession;
  // level counts from 0. Cleared stages are kept as one bit each, so stages can be cleared in any order.
  let done = game ? readProgress(game) : 0;
  const isCleared = index => Boolean(done & (1 << index));
  const isOpen = index => game.stageSelect === 'free' || (done & ((1 << index) - 1)) === (1 << index) - 1;
  // The stage to offer first: the earliest one not cleared yet, or the last one when all are cleared.
  function nextStage() {
    const index = stages.findIndex((_, number) => !isCleared(number));
    return index < 0 ? count - 1 : index;
  }
  let level = game ? nextStage() : 0;
  let currentBase;
  const rewards = new Map();
  // Opened rewards stay in memory for the visit.
  function fullReward(index) {
    if (!rewards.has(index)) {
      rewards.set(index, openReward(`${game.id}-s${index + 1}-full`).then(blob => URL.createObjectURL(blob)).catch(error => {
        rewards.delete(index);
        throw error;
      }));
    }
    return rewards.get(index);
  }
  // A stage starts from its own base image, or from the previous stage's reward when it has none.
  function startPicture(index) {
    return stages[index].base ? Promise.resolve(at(`./${stages[index].base}`)) : fullReward(index - 1);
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
    gallerySession?.abort();
    gallerySession = null;
    consentControls.hidden = name !== 'menu' && name !== 'start';
    stage.dataset.screen = name;
    markTitle.textContent = name !== 'play' ? description.name : count > 1 ? `${title}　${level + 1}/${count}` : title;
    stage.replaceChildren(...children.filter(Boolean));
    window.scrollTo(0, 0);
  }

  function hero(source, { width, height }) {
    const figure = el('figure', 'hero');
    const frame = el('div', 'illustration hero-frame');
    const image = baseImage(width, height, source);
    let shown = image;
    const zoomButton = button('zoom', '⤢', () => zoom(shown));
    zoomButton.setAttribute('aria-label', '画像を拡大');
    frame.append(image, zoomButton);
    figure.append(frame);
    if (illustrationCopyright) figure.append(el('figcaption', 'illustration-copyright', illustrationCopyright));
    return { figure, frame, image, zoomButton, show: value => { shown = value; } };
  }

  function credits() {
    const safe = url => typeof url === 'string' && /^https?:\/\//.test(url);
    const entries = links.filter(link => safe(link.url));
    if (!author && !entries.length) return null;
    const footer = el('footer', 'credits');
    if (author) {
      const line = el('p', 'credit-author');
      line.append(el('span', 'micro', 'CREATED BY'), safe(author.url) ? externalLink('', author.name, author.url) : el('strong', '', author.name));
      footer.append(line);
    }
    if (entries.length) {
      const row = el('div', 'credit-links');
      row.append(...entries.map(link => externalLink('link-chip', link.label, link.url)));
      footer.append(row);
    }
    return footer;
  }

  function menuLink() {
    if (!manifest.menu) return null;
    const link = el('a', 'secondary link-button', 'ゲーム選択へ');
    link.href = at('./');
    return link;
  }

  function shareButton(text, note) {
    const canCopy = window.isSecureContext && navigator.clipboard;
    if (offline || (!navigator.share && !canCopy)) return null;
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

  function consentFooter() {
    const footer = el('div', 'consent-footer');
    if (distributionVersion) footer.append(el('span', 'distribution-version', `d ${distributionVersion}`));
    const link = el('a', 'consent-review', '同意文の再表示');
    link.href = '#consent';
    link.addEventListener('click', event => {
      event.preventDefault();
      removeValue(consentCookie, consentPath);
      stop();
      showConsent().focus();
    });
    footer.append(link);
    return footer;
  }

  // Nothing from the game, not even its picture, is shown until the player has agreed once.
  function showConsent() {
    ambient.remove();
    const box = el('section', 'consent');
    box.id = 'consent';
    const heading = el('h1', '', title);
    heading.tabIndex = -1;
    const message = el('p', 'consent-text');
    message.append(...linkedText(consent.text));
    const note = el('p', 'hint');
    note.setAttribute('role', 'status');
    box.append(el('span', 'eyebrow', 'BEFORE YOU PLAY'), heading, message,
      button('primary', consent.button, () => {
        writeValue(consentCookie, '1', consentPath);
        sfx('tap');
        enter();
      }),
      button('secondary', '同意しない', () => { note.textContent = '同意いただけない場合は遊べません。このページを閉じてください。'; }), note);
    screen('consent', box);
    return heading;
  }

  function enter() {
    ambient.style.setProperty('--ambient-image', `url("${at(`./images/${(game ?? manifest.games[0]).id}-ambient.webp`)}")`);
    document.body.prepend(ambient);
    if (game) showStart();
    else showMenu();
  }

  function showMenu() {
    const intro = el('div', 'intro');
    intro.append(el('h1', '', title), el('p', '', '遊ぶゲームを選んでください。'));
    const list = el('nav', 'game-list');
    list.setAttribute('aria-label', 'ゲーム選択');
    for (const entry of manifest.games) {
      const kind = games[entry.game];
      const card = el('a', 'game-card');
      card.href = at(`./${entry.id}/`);
      const thumb = el('img');
      thumb.alt = '';
      thumb.width = thumb.height = 76;
      thumb.draggable = false;
      thumb.loading = 'lazy';
      thumb.src = at(`./images/${entry.id}-thumb.webp`);
      let cleared = 0;
      for (let bits = readProgress(entry); bits; bits >>= 1) cleared += bits & 1;
      const text = el('span', 'game-card-text');
      text.append(el('span', 'micro', kind.english), el('strong', '', entry.title),
        el('small', '', `${kind.name}・${entry.stages.length} ステージ${cleared ? `（${cleared} クリア）` : ''}`));
      card.append(thumb, text);
      const remaining = entry.stages.length - cleared;
      if (manifest.showProgressBadges && remaining) {
        const badge = el('span', 'progress-badge', cleared ? String(remaining) : 'New');
        badge.setAttribute('aria-label', cleared ? `未クリア ${remaining} ステージ` : 'New・未クリア');
        card.append(badge);
      }
      list.append(card);
    }
    screen('menu', intro, menuActions('top'), list, menuActions('bottom'), credits());
  }

  // Returning with the browser's Back button can restore the menu without reloading its scripts.
  window.addEventListener('pageshow', event => {
    if (event.persisted && stage.dataset.screen === 'menu') showMenu();
  });

  function menuActions(position) {
    if (game && manifest.menu) return null;
    const defaultPosition = manifest.menu ? 'top' : 'bottom';
    const galleryPosition = manifest.galleryPosition ?? defaultPosition;
    const newsPosition = manifest.announcementPosition ?? defaultPosition;
    const row = el('div', 'menu-actions');
    if (manifest.showGallery && position === galleryPosition) row.append(button('secondary', '取得済み画像ギャラリー', showRewardGallery));
    if (announcements.length && position === newsPosition) row.append(button('secondary', 'お知らせ', showAnnouncements));
    return row.childElementCount ? row : null;
  }

  function showMenuScreen(name, headingText, content) {
    const intro = el('div', 'intro');
    const heading = el('h1', '', headingText);
    heading.tabIndex = -1;
    intro.append(heading);
    const back = button('secondary', manifest.menu ? 'ゲーム選択へ戻る' : '最初の画面へ戻る', () => {
      if (game) showStart();
      else showMenu();
      [...stage.querySelectorAll('.menu-actions button')].find(action => action.textContent === headingText)?.focus();
    });
    screen(name, intro, content, back);
    heading.focus();
  }

  function showAnnouncements() {
    const list = el('div', 'announcements');
    for (const entry of announcements) {
      const article = el('article', 'announcement');
      const date = el('time', '', entry.date);
      date.dateTime = entry.date;
      const text = el('p', 'announcement-text');
      text.append(...linkedText(entry.text));
      article.append(el('h2', '', entry.title), date, text);
      list.append(article);
    }
    showMenuScreen('announcements', 'お知らせ', list);
  }

  function showRewardGallery() {
    const list = el('div', 'reward-gallery');
    const items = manifest.games.flatMap(entry => {
      const cleared = readProgress(entry);
      return entry.stages.flatMap((_, index) => cleared & (1 << index) ? [{ entry, index }] : []);
    });
    showMenuScreen('reward-gallery', '取得済み画像ギャラリー', items.length ? list : el('p', 'hint', 'ステージをクリアすると報酬画像がここに並びます。'));
    if (!items.length) return;

    const controller = new AbortController();
    gallerySession = controller;
    const { signal } = controller;
    const urls = [];
    const loads = new Map();
    const observer = new IntersectionObserver(entries => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        observer.unobserve(target);
        void loads.get(target)?.();
        loads.delete(target);
      }
    });
    signal.addEventListener('abort', () => {
      observer.disconnect();
      urls.forEach(URL.revokeObjectURL);
    }, { once: true });

    for (const { entry, index } of items) {
      const label = `${entry.title}・ステージ ${index + 1}`;
      const tile = el('figure', 'reward-tile');
      const caption = el('figcaption', '', label);
      const picture = el('div', 'reward-picture');
      const image = el('img');
      image.alt = `${label}の報酬画像`;
      image.draggable = false;
      const preview = button('reward-preview', undefined, () => zoom(image, entry.illustrationCopyright));
      preview.setAttribute('aria-label', `${image.alt}を拡大`);
      preview.append(image);
      preview.hidden = true;
      const pending = el('p', 'hint', '画像を開いています…');
      const retry = button('secondary', '画像を読み直す', load);
      retry.hidden = true;
      const save = el('a', 'secondary save', '画像を保存');
      save.hidden = true;
      picture.append(preview, pending, retry);
      tile.append(picture, caption, save);
      list.append(tile);
      loads.set(tile, load);
      observer.observe(tile);

      async function load() {
        retry.hidden = true;
        pending.hidden = false;
        try {
          const blob = await openReward(`${entry.id}-s${index + 1}-full`, signal);
          if (signal.aborted) return;
          image.src = URL.createObjectURL(blob);
          urls.push(image.src);
          preview.hidden = false;
          if (config.allowSave) {
            save.href = image.src;
            save.download = `${entry.title}-${index + 1}.webp`;
            save.hidden = false;
          }
        } catch {
          if (!signal.aborted) retry.hidden = false;
        } finally {
          if (!signal.aborted) pending.hidden = true;
        }
      }
    }
  }

  function showStart() {
    stop();
    const intro = el('div', 'intro');
    intro.append(el('h1', '', title), el('p', '', description.rules));
    const art = hero(at(`./${stages[0].base}`), stages[0]);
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
      begin.textContent = count > 1 ? `ステージ ${level + 1} をはじめる` : 'ゲームをはじめる';
      note.textContent = '';
      try {
        const source = await startPicture(level);
        if (level !== index) return;
        art.image.width = stages[index].width;
        art.image.height = stages[index].height;
        art.image.src = source;
      } catch {
        if (level === index) note.textContent = 'ステージの絵を開けませんでした。もう一度選んでください。';
      }
    }
    if (count > 1) {
      picker = el('div', 'stage-picker');
      picker.setAttribute('role', 'group');
      picker.setAttribute('aria-label', 'ステージ選択');
      for (let index = 0; index < count; index++) {
        const open = isOpen(index);
        const chip = button('stage-chip', undefined, () => choose(index));
        const stars = records[index]?.stars;
        const label = isCleared(index) ? stars >= 1 && stars <= 3 ? '★'.repeat(stars) : 'CLEAR' : open ? 'STAGE' : 'LOCK';
        chip.append(el('small', '', label), el('b', '', String(index + 1)));
        chip.setAttribute('aria-label', `ステージ ${index + 1}${isCleared(index) ? '（クリア済み）' : open ? '' : '（未開放）'}`);
        chip.disabled = !open;
        chips.push(chip);
        picker.append(chip);
      }
    }
    screen('start', intro, menuActions('top'), art.figure, picker, note, begin, menuLink(), menuActions('bottom'), credits());
    void choose(isOpen(level) ? level : nextStage());
  }

  async function play() {
    stop();
    const controller = new AbortController();
    round = controller;
    const signal = controller.signal;
    try {
      currentBase = await startPicture(level);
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
    const prefix = `${game.id}-s${level + 1}`;
    const openPiece = (index, lifetime = signal) => openReward(`${prefix}-part-${index}`, lifetime);
    const vault = parts(openPiece, signal);
    // Each stage has its own picture size, tiles, and difficulty settings.
    const stage = stages[level];
    const { settings, rule } = roundSettings(game.game, level, stage.settings);
    const stageConfig = { ...config, ...stage, settings };
    const quizKey = `fgm_quiz_${id}_${game.id}_${stage.quizBank ?? `s${level + 1}`}`;
    const quizStorage = game.game === 'quiz' ? {
      read: part => readValue(`${quizKey}_${part}`),
      write: (part, value) => writeValue(`${quizKey}_${part}`, value, rootPath),
      remove: part => removeValue(`${quizKey}_${part}`, rootPath),
    } : undefined;
    if (rule) status.before(el('p', 'hint round-rule', `今回のルール　${rule}`));
    let activeAt = document.hidden ? null : performance.now();
    let activeMs = 0;
    function track() {
      const now = performance.now();
      if (activeAt !== null) activeMs += now - activeAt;
      activeAt = isRunning() ? now : null;
    }
    document.addEventListener('visibilitychange', track, { signal });
    const complete = (won, score, details = {}) => {
      if (signal.aborted) return;
      track();
      finish(won, score, { ...details, seconds: activeMs / 1000 });
    };
    const setPaused = mount({ config: stageConfig, area, status, signal, isRunning, palette: getPalette(), level, baseUrl: currentBase, assetUrl: at,
      makeGallery: (lifetime = signal) => gallery(stageConfig, openPiece, lifetime, currentBase), openPart: vault, quizStorage, finish: complete });
    pause = value => {
      paused = value;
      track();
      setPaused?.(value);
    };
  }

  function finish(won, score, details) {
    if (!pointers.size) return showEnd(won, score, details);
    stop();
    pendingResult = () => showEnd(won, score, details);
  }

  function showEnd(won, score, details) {
    stop();
    const controller = new AbortController();
    round = controller;
    const signal = controller.signal;
    if (won && !isCleared(level)) {
      done |= readProgress(game) | (1 << level);
      writeValue(progressCookie(game), String(done), rootPath);
    }
    const last = level + 1 >= count;
    const complete = count > 1 && done === (1 << count) - 1 && (last || game.stageSelect === 'free');
    const head = el('div', 'result-head');
    const label = !won ? 'TRY AGAIN' : count > 1 ? `STAGE ${level + 1} / ${count} CLEAR` : 'STAGE CLEAR';
    head.append(el('span', 'eyebrow', label), el('h1', '', !won ? 'あと少し！' : complete ? 'コンプリート！' : 'クリア！'), el('p', '', score));
    const stars = earnedStars(won, details);
    const previous = records[level];
    const progress = Math.min(100, Math.max(0, Math.floor(details.progress ?? (won ? 100 : 0))));
    const previousBest = Number(previous?.best);
    records[level] = { stars: Math.max(stars, Number(previous?.stars) || 0), best: Math.max(progress, previousBest || 0) };
    writeValue(recordsKey, encodeURIComponent(JSON.stringify(records)), rootPath);
    if (won) {
      const badge = el('strong', 'result-stars', '★'.repeat(stars) + '☆'.repeat(3 - stars));
      badge.setAttribute('aria-label', `星${stars}個`);
      head.append(badge);
    }
    if (!won || Number.isFinite(previousBest)) {
      const best = el('div', 'best-track');
      best.setAttribute('aria-hidden', 'true');
      best.style.setProperty('--current', `${progress}%`);
      best.style.setProperty('--record', `${Math.min(100, Math.max(0, previousBest || 0))}%`);
      head.append(best, el('p', '', Number.isFinite(previousBest) ? `前回までのベスト ${previousBest}% → 今回 ${progress}%` : `今回 ${progress}%`));
    }
    const art = hero(currentBase, stages[level]);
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
    screen(won ? 'clear' : 'over', head, art.figure, compare, message, retry, forward, save, row, menuLink(), credits());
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
        const url = await fullReward(level);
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
          save.download = `${title}${count > 1 ? `-${level + 1}` : ''}.webp`;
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

  if (readValue(consentCookie) === '1') enter();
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

// Opens the encrypted tiles of one stage and releases their object URLs when the round ends.
function parts(openPiece, signal) {
  const urls = [];
  signal.addEventListener('abort', () => urls.forEach(URL.revokeObjectURL), { once: true });
  return async index => {
    const blob = await openPiece(index);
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
      const blob = await load(index, signal);
      if (signal.aborted) return;
      const region = regions[index];
      const tile = el('img', 'piece');
      tile.alt = '';
      tile.draggable = false;
      for (const [key, amount] of Object.entries(region)) {
        const total = key === 'width' || key === 'left' ? width : height;
        tile.style[key] = `${(100 * amount) / total}%`;
      }
      // WebKit may still be opening this URL when the player finishes a round.
      const url = URL.createObjectURL(blob);
      try {
        tile.src = url;
        await tile.decode();
        if (!signal.aborted) frame.append(tile);
      } finally { URL.revokeObjectURL(url); }
    } catch {
      if (signal.aborted) return;
      pending.delete(index);
      failed.add(index);
      retry.hidden = false;
    }
  }

  return { element, caption, reveal, progress };
}
