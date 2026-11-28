import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { isInside, localWorkPath } from './config.mjs';

const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp', '.png': 'image/png', '.zip': 'application/zip',
  '.md': 'text/plain; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
};

export async function serve(directory, port = '4173', host = '127.0.0.1') {
  const base = await localWorkPath(directory);
  if (!(await stat(base)).isDirectory()) throw new Error('配信するフォルダを指定してください。');
  if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) throw new Error('ポート番号は1〜65535です。');
  const server = createServer(async (request, response) => {
    if (!['GET', 'HEAD'].includes(request.method)) { response.writeHead(405, { Allow: 'GET, HEAD' }).end(); return; }
    try {
      const decoded = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
      const filename = decoded.endsWith('/') ? `${decoded}index.html` : decoded;
      const mapped = path.resolve(base, `.${filename}`);
      if (!isInside(base, mapped)) throw new Error('Outside document root');
      const actual = await realpath(mapped);
      if (!isInside(base, actual)) throw new Error('Outside document root');
      const entry = await stat(actual);
      if (!entry.isFile()) throw new Error('Expected a file');
      response.writeHead(200, {
        'Content-Type': types[path.extname(actual)] ?? 'text/plain; charset=utf-8',
        'Content-Length': entry.size, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
      });
      if (request.method === 'HEAD') { response.end(); return; }
      const stream = createReadStream(actual);
      stream.on('error', () => response.destroy());
      response.on('close', () => stream.destroy());
      stream.pipe(response);
    } catch {
      response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
    }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(Number(port), host, resolve); });
  const address = host.includes(':') ? `[${host}]` : host;
  console.log(`http://${address}:${port}/`);
  return server;
}
