import { run } from './game-ui.js';
import { decodeReward } from './vault.js';

export async function start(mount) {
  try {
    const { manifest, assets, archives, seals } = JSON.parse(document.querySelector('#game-data').textContent);
    // Some browsers disallow persistent storage for local files. The current session still keeps progress.
    const memory = new Map();
    const readValue = name => {
      if (memory.has(name)) return memory.get(name);
      try { return localStorage.getItem(name); } catch { return null; }
    };
    const writeValue = (name, value) => {
      memory.set(name, value);
      try { localStorage.setItem(name, value); } catch { /* Progress remains in memory. */ }
    };
    const removeValue = name => {
      // Mask a stale stored value if the browser refuses to clear it.
      memory.set(name, null);
      try { localStorage.removeItem(name); } catch { /* The reset still takes effect for this visit. */ }
    };
    const at = file => `data:image/webp;base64,${assets[file.replace(/^\.\//, '')]}`;
    async function openReward(id, signal) {
      signal?.throwIfAborted();
      const data = atob(archives[id]);
      const bytes = new Uint8Array(data.length);
      for (let index = 0; index < bytes.length; index++) bytes[index] = data.charCodeAt(index);
      return decodeReward(id, new Blob([bytes]), seals);
    }
    await run(manifest, { at, rootPath: '/', readValue, writeValue, removeValue, loadGame: async () => ({ mount }), openReward, offline: true });
  } catch (error) {
    const app = document.querySelector('#app');
    app.textContent = error.message;
    app.removeAttribute('aria-busy');
  }
}
