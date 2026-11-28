import { lstat, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { Uint8ArrayReader, Uint8ArrayWriter, ZipReader } from '@zip.js/zip.js';
import { localWorkPath } from './config.mjs';

const pixApi = 'https://api.pixai.art/v2';
const maxImageBytes = 40 * 1024 * 1024;

async function request(url, service, { key, body } = {}) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(180_000),
    ...(key && { headers: { Authorization: `Bearer ${key}`, ...(body && { 'Content-Type': 'application/json' }) } }),
    ...(body && { method: 'POST', body: JSON.stringify(body) }),
  }).catch(() => { throw new Error(`${service} に接続できませんでした。`); });
  if (!response.ok) throw new Error(`${service} の要求に失敗しました (HTTP ${response.status})。`);
  return response;
}

async function imageBytes(response) {
  const chunks = [];
  let total = 0;
  for await (const chunk of response.body) {
    total += chunk.length;
    if (total > maxImageBytes) throw new Error('画像のダウンロードが40 MiBを超えました。');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, total);
}

async function pixResponse(response) {
  return response.json().catch(() => { throw new Error('PixAI から予期しない形式の応答がありました。'); });
}

async function novelAI({ prompt, model, parameters = {} }, key) {
  if (typeof model !== 'string' || !model) throw new Error('NovelAI の model を指定してください。');
  const response = await request('https://image.novelai.net/ai/generate-image', 'NovelAI', {
    key, body: { input: prompt, model, action: 'generate', parameters: { ...parameters, n_samples: 1 } },
  });
  const bytes = await imageBytes(response);
  if (bytes.subarray(0, 2).toString() !== 'PK') return bytes;
  const reader = new ZipReader(new Uint8ArrayReader(bytes), { useWebWorkers: false });
  try {
    const entry = (await reader.getEntries()).find(file => !file.directory && /\.(png|jpeg|jpg|webp)$/i.test(file.filename));
    if (!entry || entry.uncompressedSize > maxImageBytes) throw new Error('NovelAI のZIPに利用可能な画像がありません。');
    return await entry.getData(new Uint8ArrayWriter(), { checkSignature: true });
  } finally {
    await reader.close();
  }
}

async function pixAI({ prompt, modelVersionId, parameters = {} }, key) {
  if (typeof modelVersionId !== 'string' || !modelVersionId) throw new Error('PixAI の modelVersionId を文字列で指定してください。');
  const service = 'PixAI';
  const create = await request(`${pixApi}/image/create`, service, { key, body: { ...parameters, prompt, modelVersionId } });
  const { id } = await pixResponse(create);
  if (typeof id !== 'string' || !id) throw new Error('PixAI タスクIDを取得できませんでした。');
  for (let polls = 0; polls < 90; polls++) {
    await new Promise(resolve => setTimeout(resolve, 2000));
    let response;
    try { response = await request(`${pixApi}/task/${encodeURIComponent(id)}`, service, { key }); }
    catch (error) { if (polls < 3 && error.message.includes('HTTP 404')) continue; throw error; }
    const { status, outputs } = await pixResponse(response);
    if (status === 'completed') {
      const url = outputs?.mediaUrls?.[0];
      if (typeof url !== 'string' || !url.startsWith('https://')) throw new Error('PixAI の画像URLを取得できませんでした。');
      return imageBytes(await request(url, service));
    }
    if (status === 'failed' || status === 'cancelled') throw new Error(`PixAI の生成が終了しました (${status})。`);
  }
  throw new Error(`PixAI の生成待ち時間を超えました。タスクID ${id}`);
}

export async function generate(service, input, filename) {
  const providers = { novelai: ['NOVELAI_API_TOKEN', novelAI], pixai: ['PIXAI_API_KEY', pixAI] };
  if (!Object.hasOwn(providers, service)) throw new Error('画像生成は novelai または pixai を指定してください。');
  const [envName, create] = providers[service];
  const key = process.env[envName];
  if (!key) throw new Error(`${envName} がありません。Sample.env.txt に書いて npm run game -- env を実行するか、実行環境に設定してください。`);
  const requestFile = await localWorkPath(input);
  const args = JSON.parse((await readFile(requestFile, 'utf8')).replace(/^\uFEFF/, ''));
  if (typeof args?.prompt !== 'string' || !args.prompt.trim()) throw new Error('画像生成用の prompt が必要です。');
  const destination = await localWorkPath(path.dirname(filename));
  const output = path.join(destination, path.basename(filename));
  if (path.extname(output).toLowerCase() !== '.webp') throw new Error('画像生成の出力は新しい .webp ファイル名で指定してください。');
  const exists = await lstat(output).catch(error => { if (error.code === 'ENOENT') return null; throw error; });
  if (exists) throw new Error('同名の画像があります。新しい出力ファイル名を選んでください。');
  const bytes = await create(args, key);
  const image = await sharp(bytes, { limitInputPixels: 30_000_000 }).autoOrient().webp({ quality: 91 }).toBuffer();
  await writeFile(output, image, { flag: 'wx' });
  return output;
}
