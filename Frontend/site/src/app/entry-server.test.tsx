// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { paths, render, robots, sitemap } from './entry-server.js';
import { brand } from '../shared/config/brand.js';
import { parsePath } from '../shared/config/routes.js';

/** T-5001: the finished HTML every visitor and search engine gets. */
describe('prerendered pages', () => {
  it.each(paths)('%s has its own language, one heading, a description and links to both languages', async (path) => {
    const { lang, head, body } = await render(path);
    expect(lang).toBe(path === '/hi' || path.startsWith('/hi/') ? 'hi' : 'en');
    expect(body.match(/<h1[ >]/g)).toHaveLength(1);
    expect(head).toMatch(/<title>[^<]{5,}<\/title>/);
    expect(head).toMatch(/<meta name="description" content="[^"]{20,}"/);
    expect(head.match(/rel="alternate" hreflang="(en|hi)"/g)).toHaveLength(2);
    // A missing translation shows up as its key or an unfilled placeholder.
    expect(head + body).not.toMatch(/\{\{|(pages|common|legal):/);
  });

  it('gives every page its own title', async () => {
    const titles = await Promise.all(paths.map(async (p) => /<title>(.*)<\/title>/.exec((await render(p)).head)?.[1]));
    expect(new Set(titles).size).toBe(paths.length);
  });

  it('links only to pages that exist, and stays in the same language', async () => {
    for (const path of paths) {
      const { body } = await render(path);
      const { locale } = parsePath(path);
      const main = /<main[\s\S]*<\/main>/.exec(body)?.[0] ?? '';
      const hrefs = [...main.matchAll(/href="(\/[^"#?]*)/g)].map((m) => parsePath(m[1] ?? ''));
      expect(hrefs.filter((h) => h.page === null || h.locale !== locale), path).toEqual([]);
    }
  });

  it('names the product from the brand file', async () => {
    expect((await render('/')).head).toContain(`content="${brand.name}"`);
  });

  it('keeps an unknown address out of search engines', async () => {
    const { head, body } = await render('/nope');
    expect(head).toContain('noindex');
    expect(body.match(/<h1[ >]/g)).toHaveLength(1);
  });

  it('lists every page in the sitemap', () => {
    expect(sitemap().match(/<loc>/g)).toHaveLength(paths.length);
    expect(robots()).toContain('/sitemap.xml');
  });
});
