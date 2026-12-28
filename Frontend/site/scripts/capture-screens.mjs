#!/usr/bin/env node
// Retakes the product pictures in public/screens from a running, seeded stack (API + Frontend/web), light and dark.
// Run it after the app's look or the brand changes:  APP_URL=http://localhost:5175 pnpm --filter @books/site screens
// ONLY=ledger skips the app screens and retakes just the still picture of the book.
// The clip leaves out the sidebar and top bar, so no picture contains the product name (HANDOFF §7.3).
import { spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
// Playwright is the API's dependency (it prints the PDFs), so it is resolved from there. PLAYWRIGHT_PATH overrides it.
const { chromium } = createRequire(join(here, '../../../Backend/api/package.json'))(process.env.PLAYWRIGHT_PATH || 'playwright');
const APP = process.env.APP_URL || 'http://localhost:5175';
const OUT = join(here, '../public/screens');
const TMP = mkdtempSync(join(tmpdir(), 'screens-'));

const SHOTS = {
  'business-owner': {
    dashboard: '/',
    parties: '/statement/parties',
    invoices: '/sales/invoices',
    bills: '/purchase/bills',
    stock: '/inventory/stock',
    receivables: '/outstanding/receivables',
    gst: '/gst?period=2026-12',
    profit: '/reports/profit-and-loss',
    audit: '/settings/audit',
  },
  'ca-owner': { practice: '/', review: '/practice/review', clients: '/practice/clients' },
};
// Seed names read as test data. These are the same rows with everyday sample names.
const NAMES = [
  [/\[[a-z-]*seed[a-z-]*\]\s*/gi, ''],
  [/Demo Company A/g, 'Mehta Hardware'],
  [/Demo Company B/g, 'Nisha Textiles'],
  [/Demo CA Firm/g, 'Rao & Associates'],
  [/Good (morning|afternoon|evening), \S+/g, 'Good $1, Asha'],
  [/Demo Gadget/g, 'Steel hinge'],
  [/Demo Gizmo/g, 'Door handle'],
  [/Demo Widget/g, 'Brass tap'],
  [/ \(Demo\)/g, ''],
];

const browser = await chromium.launch();
await Promise.all(
  // One sign-in per user: a second session of the same user ends the first.
  Object.entries(process.env.ONLY === 'ledger' ? {} : SHOTS).map(async ([user, pages]) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1.5, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await page.goto(`${APP}/login`);
    await page.locator('input[type=email]').fill(`demo-${user}@demo.booksERP.test`);
    await page.locator('input[type=password]').fill(process.env.DEMO_PASSWORD || 'Demo@12345');
    await page.keyboard.press('Enter');
    await page.waitForURL((url) => !url.pathname.includes('login'));
    for (const [mode, name, path] of ['light', 'dark'].flatMap((m) => Object.entries(pages).map(([n, p]) => [m, n, p]))) {
      // The app opens light unless the person chose otherwise.
      await page.evaluate((m) => localStorage.setItem('booksERP.web.themeMode', m), mode);
      await page.goto(APP + path);
      await page.locator('main :is(h1, h2)').first().waitFor();
      await page.waitForTimeout(2500); // data, charts and fonts settle
      await page.evaluate(
        (names) => {
          const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          const rules = names.map(([source, flags, to]) => [new RegExp(source, flags), to]);
          while (walker.nextNode()) {
            let text = walker.currentNode.nodeValue;
            for (const [from, to] of rules) text = text.replace(from, to);
            if (text !== walker.currentNode.nodeValue) walker.currentNode.nodeValue = text;
          }
        },
        NAMES.map(([re, to]) => [re.source, re.flags, to]),
      );
      const file = join(TMP, `${name}-${mode}.png`);
      await page.screenshot({ path: file, clip: { x: 256, y: 57, width: 1024, height: 704 } });
      const done = spawnSync('convert', [file, '-quality', '82', join(OUT, `${name}-${mode}.webp`)]);
      if (done.status !== 0) throw new Error('ImageMagick "convert" is needed to write WebP files.');
      console.log(`${name}-${mode}`);
    }
  }),
);
await browser.close();

// The still picture of the open book, and the card shown when a link is shared, taken from the live scene.
// Needs this site's own dev server too (SITE_DEV_URL).
const SITE = process.env.SITE_DEV_URL || 'http://localhost:5177';
const gl = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
for (const mode of ['light', 'dark']) {
  const page = await gl.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 });
  await page.addInitScript((m) => localStorage.setItem('site.theme', m), mode);
  await page.goto(SITE);
  await page.locator('canvas.opacity-100').waitFor();
  await page.evaluate(() => void window.scrollTo(0, window.innerHeight * 0.9));
  await page.waitForTimeout(1500);
  if (mode === 'light') await page.screenshot({ path: join(OUT, 'social.png'), clip: { x: 60, y: 128, width: 1380, height: 725 }, scale: 'css' });
  await page.addStyleTag({ content: 'header, h1, h1 ~ * { visibility: hidden } body, body * { background: transparent !important }' });
  const file = join(TMP, `ledger-${mode}.png`);
  await page.screenshot({ path: file, omitBackground: true, clip: { x: 480, y: 132, width: 960, height: 720 } });
  spawnSync('convert', [file, '-quality', '86', join(OUT, `ledger-${mode}.webp`)]);
  console.log(`ledger-${mode}`);
}
await gl.close();
