#!/usr/bin/env node
// Serves dist/ the way a static host does: /pricing gives pricing/index.html and an unknown address gives 404.html.
// (`vite preview` answers every address with the home page, which is wrong for a prerendered site.)
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const port = Number(process.env.PORT || 5177);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain' };

createServer(async (request, response) => {
  // Resolving against a fixed origin drops any "..", so a request cannot leave dist/.
  const path = normalize(decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname));
  const file = join(dist, extname(path) ? path : join(path, 'index.html'));
  const body = file.startsWith(dist) ? await readFile(file).catch(() => null) : null;
  response.writeHead(body ? 200 : 404, { 'Content-Type': TYPES[body ? extname(file) : '.html'] ?? 'application/octet-stream' });
  response.end(body ?? (await readFile(join(dist, '404.html'))));
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
