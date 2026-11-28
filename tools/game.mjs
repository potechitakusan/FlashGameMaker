import { spawn } from 'node:child_process';
import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { autoMask, build, maskPreview } from './build.mjs';
import { localWorkPath, maxGames, maxStages, root, work } from './config.mjs';
import { adoptEnv, loadEnv } from './env.mjs';
import { generate } from './providers.mjs';
import { serve } from './serve.mjs';
import { enemyPacks, games, themes } from '../src/catalog.js';

const help = `FlashGameMaker
  npm run game -- catalog
  npm run game -- env
  npm run game -- init <id> <game> <基本画像> <報酬画像> [2段階目以降の報酬画像...]
  npm run game -- automask work/<id>/game.json [背景を透過した切り抜き画像] [--game <ゲームのid>] [--stage <番号>]
  npm run game -- build work/<id>/game.json [--offline]
  npm run game -- mask work/<id>/game.json [--game <ゲームのid>] [--stage <番号>]
  npm run game -- serve work/<id>/dist [port] [host]
  npm run game -- generate <novelai|pixai> work/<id>/image.json work/<id>/image.webp
  npm run game -- deploy work/<id>/dist <pages-project> <branch> [--create]`;

async function publish(directory, project, branch, create) {
  if (!/^[a-z0-9][a-z0-9-]{0,57}$/.test(project ?? '') || !/^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,99}$/.test(branch ?? '') || branch.includes('..')) {
    throw new Error('Cloudflare Pages のプロジェクト名とブランチを指定してください。');
  }
  if (!process.env.CLOUDFLARE_API_TOKEN || !process.env.CLOUDFLARE_ACCOUNT_ID) {
    throw new Error('CLOUDFLARE_API_TOKEN と CLOUDFLARE_ACCOUNT_ID がありません。Sample.env.txt に書いて npm run game -- env を実行するか、実行環境に設定してください。');
  }
  const target = await localWorkPath(directory);
  if (path.basename(target) !== 'dist') throw new Error('ビルド先の dist/ を指定してください。');
  const manifest = JSON.parse(await readFile(path.join(target, 'game.json'), 'utf8'));
  const first = manifest.games?.[0];
  if (!Object.hasOwn(games, first?.game ?? '') || !/^[a-z0-9-]+$/.test(first.id) || !(await stat(path.join(target, 'rewards', `${first.id}-s1-full.zip`))).isFile()) {
    throw new Error('FlashGameMaker がビルドした配布用ファイルを指定してください。');
  }
  const npm = process.env.npm_execpath;
  if (!npm) throw new Error('公開コマンドは npm run game -- deploy で起動してください。');
  async function wrangler(...options) {
    await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [npm, 'exec', '--yes', '--package=wrangler', '--', 'wrangler', 'pages', ...options], { cwd: root, stdio: 'inherit' });
      child.once('error', reject);
      child.once('exit', code => code === 0 ? resolve() : reject(new Error(`Wrangler の処理に失敗しました (${code})。`)));
    });
  }
  if (create) await wrangler('project', 'create', project, '--production-branch', branch);
  await wrangler('deploy', target, '--project-name', project, '--branch', branch);
}

// Starts a project from two images, with settings a developer can build as they are or adjust.
async function init(id, game, ...sources) {
  if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(id)) throw new Error('id は半角の英小文字、数字、ハイフンで40文字以内にしてください。');
  if (!Object.hasOwn(games, game)) throw new Error(`game は ${Object.keys(games).join(', ')} から選んでください。`);
  const extensions = sources.map(source => path.extname(source).toLowerCase());
  if (extensions.some(extension => !['.png', '.jpg', '.jpeg', '.webp'].includes(extension))) throw new Error('画像は PNG、JPEG、WebP を指定してください。');
  for (const source of sources) if (!(await stat(source)).isFile()) throw new Error(`${source} はファイルではありません。`);
  const directory = path.join(work, id);
  await mkdir(directory, { recursive: true });
  const names = extensions.map((extension, index) => `${index ? sources.length > 2 ? `reward-${index}` : 'reward' : 'base'}${extension}`);
  const samples = {
    territory: { mask: [[.3, .1], [.7, .1], [.85, .95], [.15, .95]] },
    quiz: { questions: [{ text: 'ここに問題文を書きます', choices: ['正解の選択肢', '別の選択肢', '別の選択肢'], answer: 0 }] },
  };
  const config = { game, title: games[game].name, theme: 'tide', images: { base: names[0], ...(names.length > 2 ? { rewards: names.slice(1) } : { reward: names[1] }) },
    ...(samples[game] && { settings: samples[game] }) };
  const file = path.join(directory, 'game.json');
  // The exclusive flag keeps an existing project from being overwritten.
  await writeFile(file, `${JSON.stringify(config, null, 2)}\n`, { flag: 'wx' }).catch(error => {
    throw error.code === 'EEXIST' ? new Error(`work/${id}/game.json は既にあります。別の id を指定してください。`) : error;
  });
  await Promise.all(sources.map((source, index) => copyFile(source, path.join(directory, names[index]))));
  return file;
}

// Takes --game <id> and --stage <n> out of a mask command's arguments.
function maskTarget(args) {
  const target = {};
  const rest = [];
  for (let index = 0; index < args.length; index++) {
    if (args[index] === '--game' || args[index] === '--stage') {
      const value = args[index + 1];
      if (value === undefined) throw new Error(help);
      if (args[index] === '--game') target.game = value;
      else if (/^[1-9]\d?$/.test(value)) target.stage = Number(value);
      else throw new Error('--stage は1から始まるステージ番号で指定してください。');
      index++;
    } else rest.push(args[index]);
  }
  return { target, rest };
}

const [command, ...args] = process.argv.slice(2);
try {
  await loadEnv();
  switch (command) {
    case 'env':
      if (args.length) throw new Error(help);
      console.log(`.env に保存しました: ${(await adoptEnv()).join(', ')}`);
      console.log('Sample.env.txt は空の状態に戻しました。');
      break;
    case 'catalog':
      console.log(JSON.stringify({ games, themes, enemyPacks, limits: { maxGames, maxStages } }, null, 2));
      break;
    case 'init':
      if (args.length < 4 || args.length > 3 + maxStages) throw new Error(help);
      console.log(await init(...args));
      break;
    case 'build':
      if (args.length !== 1 && !(args.length === 2 && args[1] === '--offline')) throw new Error(help);
      console.log(await build(args[0], { offline: args[1] === '--offline', warn: message => console.error(`注意: ${message}`) }));
      break;
    case 'automask': {
      const { target, rest } = maskTarget(args);
      if (rest.length < 1 || rest.length > 2) throw new Error(help);
      console.log((await autoMask(rest[0], rest[1], target)).join('\n'));
      break;
    }
    case 'mask': {
      const { target, rest } = maskTarget(args);
      if (rest.length !== 1) throw new Error(help);
      console.log((await maskPreview(rest[0], target)).join('\n'));
      break;
    }
    case 'serve':
      if (!args.length || args.length > 3) throw new Error(help);
      await serve(...args);
      break;
    case 'generate':
      if (args.length !== 3) throw new Error(help);
      console.log(await generate(...args));
      break;
    case 'deploy':
      if (args.length !== 3 && !(args.length === 4 && args[3] === '--create')) throw new Error(help);
      await publish(...args);
      break;
    case undefined:
    case 'help':
    case '--help':
      console.log(help);
      break;
    default:
      throw new Error(help);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
