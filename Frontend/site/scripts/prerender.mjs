#!/usr/bin/env node
// Last step of `pnpm build`: writes one finished HTML file per page and language, so visitors and search engines get text
// before any script runs. The output in dist/ is plain files for any static host.
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const { paths, render, sitemap, robots } = await import(join(root, 'dist-ssr/entry-server.js'));
const template = await readFile(join(dist, 'index.html'), 'utf8');

async function page(path, file) {
  const { lang, head, body } = await render(path);
  // Function replacements: page text may contain "$", which a string replacement would interpret.
  const html = template
    .replace('<html lang="en">', () => `<html lang="${lang}">`)
    .replace('<!--head-->', () => head)
    .replace('<!--app-->', () => body);
  await mkdir(dirname(join(dist, file)), { recursive: true });
  await writeFile(join(dist, file), html);
}

await Promise.all(paths.map((path) => page(path, join(path, 'index.html'))));
await page('/not-found', '404.html');
await writeFile(join(dist, 'sitemap.xml'), sitemap());
await writeFile(join(dist, 'robots.txt'), robots());
await rm(join(root, 'dist-ssr'), { recursive: true, force: true });
console.log(`prerendered ${paths.length} pages, 404.html, sitemap.xml and robots.txt`);
