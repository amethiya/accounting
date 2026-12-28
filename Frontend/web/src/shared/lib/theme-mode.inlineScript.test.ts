import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { THEME_MODE_STORAGE_KEY } from './theme-mode.js';

// Vitest's project root for this workspace is `Frontend/web` (see vitest.config.ts),
// so `process.cwd()` is `Frontend/web` regardless of which directory this file runs
// from — more robust here than an `import.meta.url`-relative path under Vite's
// module transform.
const indexHtmlPath = resolve(process.cwd(), 'index.html');

describe('index.html pre-paint inline script', () => {
  it('uses the same storage key literal as THEME_MODE_STORAGE_KEY (T-0311)', () => {
    const html = readFileSync(indexHtmlPath, 'utf-8');
    expect(html).toContain(`'${THEME_MODE_STORAGE_KEY}'`);
  });

  it('follows the computer only when the person chose that', () => {
    const html = readFileSync(indexHtmlPath, 'utf-8');
    expect(html).toContain("stored === 'system' && window.matchMedia");
  });

  it('carries no colour values — only color-scheme prevents the white flash', () => {
    const html = readFileSync(indexHtmlPath, 'utf-8');
    const scriptMatch = /<script>([\s\S]*?)<\/script>/.exec(html);
    expect(scriptMatch).not.toBeNull();
    const script = scriptMatch?.[1] ?? '';
    expect(script).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(script).not.toMatch(/rgba?\(/);
    expect(script).toContain('colorScheme');
  });

  it('runs before the module script tag, so data-theme is set before React can mount', () => {
    const html = readFileSync(indexHtmlPath, 'utf-8');
    const inlineIndex = html.indexOf(THEME_MODE_STORAGE_KEY);
    const moduleIndex = html.indexOf('src="/src/main.tsx"');
    expect(inlineIndex).toBeGreaterThan(-1);
    expect(moduleIndex).toBeGreaterThan(-1);
    expect(inlineIndex).toBeLessThan(moduleIndex);
  });
});
