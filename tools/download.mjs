import path from 'node:path';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { root } from './config.mjs';
import { games, themes } from '../src/catalog.js';

const escapeHtml = text => text.replace(/[&<>"']/g, character => `&#${character.charCodeAt(0)};`);
const inlineScript = text => text.replace(/<\/script/gi, '<\\/script');

export async function writeDownloads(staging, manifest, seals, credits) {
  const output = path.join(staging, 'html');
  const source = path.join(root, 'src');
  const { theme } = manifest;
  const [template, css, zip, license, zipLicense, assetNotice] = await Promise.all([
    readFile(path.join(source, 'index.html'), 'utf8'),
    readFile(path.join(source, 'style.css'), 'utf8'),
    readFile(path.join(root, 'node_modules', '@zip.js', 'zip.js', 'dist', 'zip.min.js'), 'utf8'),
    readFile(path.join(root, 'LICENSE'), 'utf8'),
    readFile(path.join(root, 'node_modules', '@zip.js', 'zip.js', 'LICENSE'), 'utf8'),
    readFile(path.join(root, 'assets', 'NOTICE.md'), 'utf8'),
  ]);
  const bundled = new Map();
  await mkdir(output);
  const base64 = file => readFile(path.join(staging, file), 'base64');
  for (const game of manifest.games) {
    if (!bundled.has(game.game)) {
      const result = await build({ bundle: true, format: 'iife', target: 'es2022', write: false, charset: 'utf8',
        stdin: { resolveDir: source, contents: `import { start } from './offline.js'; import { mount } from './${game.game}.js'; void start(mount);` } });
      bundled.set(game.game, result.outputFiles[0].text);
    }
    const usesEnemyPack = games[game.game].usesEnemyPack;
    const usesLaserPieces = game.game === 'laser-mirror';
    const assetFiles = [`images/${game.id}-ambient.webp`, ...game.stages.map(stage => stage.base).filter(Boolean),
      ...(usesLaserPieces ? ['images/laser-pieces.webp'] : []),
      ...(usesEnemyPack ? ['scout', 'heavy', 'mid', 'boss'].map(role => `enemies/${game.enemyPack}/${role}.webp`) : [])];
    const archiveIds = game.stages.flatMap(({ regions }, index) => {
      const prefix = `${game.id}-s${index + 1}`;
      return [`${prefix}-full`, ...regions.map((_, part) => `${prefix}-part-${part}`)];
    });
    const assets = Object.fromEntries(await Promise.all(assetFiles.map(async file => [file, await base64(file)])));
    const archives = Object.fromEntries(await Promise.all(archiveIds.map(async id => [id, await base64(`rewards/${id}.zip`)])));
    const data = JSON.stringify({
      manifest: { ...manifest, menu: false, title: game.title, games: [game] }, assets, archives,
      seals: seals.map(part => Object.fromEntries(archiveIds.map(id => [id, part[id]]))),
    }).replaceAll('<', '\\u003c');
    const info = [license, zipLicense, (usesEnemyPack || usesLaserPieces) && assetNotice, credits].filter(Boolean).join('\n\n').replaceAll('--', '- -');
    const baseColor = game.baseColor ?? manifest.baseColor;
    const values = {
      game: game.id, theme, title: escapeHtml(game.title), themeColor: baseColor ?? themes[theme].color,
      baseColorAttributes: baseColor ? ` data-custom-color style="--base-color: ${baseColor}"` : '',
      colorScheme: theme === 'ribbon' ? 'dark' : 'light',
      description: escapeHtml(games[game.game].rules), preview: '<link rel="icon" href="data:,">',
      headAssets: `<style>\n${css}\n  </style>`,
      bodyAssets: `<!--\n${info}\n  -->\n  <script id="game-data" type="application/json">${data}</script>\n  <script>${inlineScript(zip)}\n${inlineScript(bundled.get(game.game))}</script>`,
    };
    const html = template.replace(/\{\{(\w+)\}\}/g, (_, key) => values[key]);
    await writeFile(path.join(output, `game-${game.id}.html`), html);
  }
  return output;
}
