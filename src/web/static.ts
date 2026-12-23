import { readFile, stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const PUBLIC = fileURLToPath(new URL('../../public/', import.meta.url));

const TYPES: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

/** Sends `public/<path>`. False when there is no such file, or the path points outside `public/`. */
export async function sendStatic(req: IncomingMessage, res: ServerResponse, path: string): Promise<boolean> {
  const file = resolve(join(PUBLIC, path));
  const type = TYPES[extname(file)];
  if (!type || path.includes('\0') || !file.startsWith(resolve(PUBLIC) + sep)) return false;
  const info = await stat(file).catch(() => null);
  if (!info?.isFile()) return false;
  const headers = { ETag: `"${info.size}-${Math.floor(info.mtimeMs)}"`, 'Cache-Control': 'no-cache' };
  if (req.headers['if-none-match'] === headers.ETag) {
    res.writeHead(304, headers).end();
    return true;
  }
  const body = await readFile(file);
  res.writeHead(200, { ...headers, 'Content-Type': type, 'Content-Length': body.length }).end(body);
  return true;
}
