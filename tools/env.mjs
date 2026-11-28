import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { root } from './config.mjs';

// Sample.env.txt is the form a developer fills in. It is part of the kit, so it must not keep the values.
// `.env` is where the values are kept. Git ignores it.
const names = { sample: 'Sample.env.txt', env: '.env' };
const assignment = /^(\s*(?:export\s+)?[A-Za-z_][A-Za-z0-9_]*\s*=).*$/;

async function read(file) {
  return readFile(file, 'utf8').then(text => text.replace(/^﻿/, '')).catch(error => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
}

// Values already set in the environment win, so a developer can still set them in the shell.
export async function loadEnv(directory = root) {
  const text = await read(path.join(directory, names.env));
  if (text === null) return;
  for (const [key, value] of Object.entries(parseEnv(text))) {
    if (value && !process.env[key]) process.env[key] = value;
  }
}

// Moves what the developer wrote in Sample.env.txt into .env and empties the form again.
// Returns the names that were stored, never the values.
export async function adoptEnv(directory = root) {
  const samplePath = path.join(directory, names.sample);
  const envPath = path.join(directory, names.env);
  const sample = await read(samplePath);
  if (sample === null) throw new Error(`${names.sample} がありません。`);
  const filled = Object.entries(parseEnv(sample)).filter(([, value]) => value);
  if (!filled.length) throw new Error(`${names.sample} に値が書かれていません。「名前=値」の形で、= の右に値を書いてください。`);
  const stored = { ...parseEnv(await read(envPath) ?? ''), ...Object.fromEntries(filled) };
  const lines = Object.entries(stored).map(([key, value]) => `${key}=${/^[\w.:/+=@-]*$/.test(value) ? value : JSON.stringify(value)}`);
  await writeFile(envPath, `${lines.join('\n')}\n`, { mode: 0o600 });
  const blank = sample.split(/(?<=\n)/).map(line => {
    const ending = line.match(/\r?\n$/)?.[0] ?? '';
    return line.slice(0, line.length - ending.length).replace(assignment, '$1') + ending;
  }).join('');
  await writeFile(samplePath, blank);
  return filled.map(([key]) => key);
}

// Names in Sample.env.txt that still carry a value. The kit is published with none.
export async function filledSample(directory = root) {
  return Object.entries(parseEnv(await read(path.join(directory, names.sample)) ?? '')).filter(([, value]) => value).map(([key]) => key);
}
