import { run } from './game-ui.js';
import { decodeReward } from './vault.js';

// A game's own Pages URL can be one directory below this script.
const at = file => new URL(file, import.meta.url).href;
const rootPath = new URL('./', import.meta.url).pathname;
const readValue = name => document.cookie.split('; ').find(entry => entry.startsWith(`${name}=`))?.slice(name.length + 1);
const writeValue = (name, value, path) => {
  document.cookie = `${name}=${value}; Max-Age=31536000; Path=${path}; SameSite=Lax`;
};
const removeValue = (name, path) => {
  document.cookie = `${name}=; Max-Age=0; Path=${path}; SameSite=Lax`;
};

async function openReward(id, signal) {
  const [response, ...parts] = await Promise.all([
    fetch(at(`./rewards/${id}.zip`), { signal }),
    import('./seal-0.js'), import('./seal-1.js'), import('./seal-2.js'),
  ]);
  if (!response.ok) throw new Error('報酬ZIPを読み込めませんでした。');
  return decodeReward(id, await response.blob(), parts.map(part => part.default));
}

try {
  const response = await fetch(at('./game.json'));
  if (!response.ok) throw new Error('ゲーム設定を読み込めませんでした。');
  await run(await response.json(), { at, rootPath, readValue, writeValue, removeValue, loadGame: kind => import(`./${kind}.js`), openReward });
} catch (error) {
  const app = document.querySelector('#app');
  app.textContent = error.message;
  app.removeAttribute('aria-busy');
}
