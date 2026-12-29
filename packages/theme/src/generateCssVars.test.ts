import { describe, expect, it } from 'vitest';

import { fixtureBrand } from './__fixtures__/fixtureBrand.js';
import { assertBrand } from './brand.js';
import { generateCssVars, toCssText, toThemeStylesheet } from './generateCssVars.js';
import { COLOR_TOKENS, colorVarName } from './tokens/semantic.js';

// `packages/theme` ships no brand values of its own (T-0311 WP-F) — these tests
// exercise the mechanism (`assertBrand`, `generateCssVars`, `toThemeStylesheet`)
// against the test-only `fixtureBrand`, never a shipped brand file. Per-brand
// coverage (real palettes, both modes) lives in each portal's own
// `app/theme/brands.test.ts`.

describe('assertBrand', () => {
  it('accepts a brand that satisfies the contract, in both modes', () => {
    expect(() => assertBrand(fixtureBrand, 'fixture')).not.toThrow();
  });

  it('rejects a brand missing a colour token in "colors" (light mode)', () => {
    const broken = { ...fixtureBrand, colors: { primary: '#000000' } };
    expect(() => assertBrand(broken, 'broken')).toThrow(/missing colour "background" in light mode/);
  });

  it('rejects a brand missing a colour token in "darkColors" (dark mode), naming the file and the token', () => {
    const broken = { ...fixtureBrand, darkColors: { primary: '#89ABCD' } };
    expect(() => assertBrand(broken, 'broken-dark')).toThrow(/Brand "broken-dark" is missing colour "background" in dark mode\./);
  });

  it('rejects a brand missing "darkColors" entirely', () => {
    const { darkColors: _darkColors, ...broken } = fixtureBrand as typeof fixtureBrand & { darkColors?: unknown };
    expect(() => assertBrand(broken, 'no-dark')).toThrow(/missing "darkColors" \(dark mode\)/);
  });
});

describe('generateCssVars — light mode', () => {
  it('emits one CSS variable per colour token, plus radius, font and the title band and second colour, for light mode by default', () => {
    assertBrand(fixtureBrand, 'fixture');
    const vars = generateCssVars(fixtureBrand);
    expect(Object.keys(vars)).toHaveLength(COLOR_TOKENS.length + 2 + 8 + 2);
    expect(vars['--color-primary']).toBe('#123456');
    expect(vars['--color-surface-muted']).toBe('#E8E8E8');
    expect(vars['--radius']).toBe('6px');
  });

  it('changing one brand value changes the generated CSS — the white-label claim', () => {
    const variant = { ...fixtureBrand, colors: { ...fixtureBrand.colors, primary: '#654321' } };
    assertBrand(fixtureBrand, 'fixture');
    assertBrand(variant, 'fixture-variant');
    expect(toCssText(fixtureBrand)).not.toBe(toCssText(variant));
    expect(generateCssVars(variant)['--color-primary']).toBe('#654321');
  });
});

describe('generateCssVars — dark mode (T-0311 D1)', () => {
  it('reads darkColors instead of colors when mode is "dark"', () => {
    assertBrand(fixtureBrand, 'fixture');
    const vars = generateCssVars(fixtureBrand, 'dark');
    expect(vars['--color-background']).toBe('#0A0A0A');
    expect(vars['--color-primary']).toBe('#89ABCD');
  });

  it('throws rather than silently falling back to light values when darkColors is absent', () => {
    const brand = { ...fixtureBrand, darkColors: undefined };
    // @ts-expect-error deliberately constructing an invalid Brand for the test
    expect(() => generateCssVars(brand, 'dark')).toThrow(/no "darkColors"/);
  });
});

describe('page-title band', () => {
  it('is the primary in light mode, and a raised neutral with the primary on its button in dark mode', () => {
    assertBrand(fixtureBrand, 'fixture');
    expect(generateCssVars(fixtureBrand)['--color-header']).toBe(fixtureBrand.colors.primary);
    expect(generateCssVars(fixtureBrand)['--color-header-action']).toBe(fixtureBrand.colors.primaryForeground);
    expect(generateCssVars(fixtureBrand, 'dark')['--color-header']).toBe(fixtureBrand.darkColors.surfaceElevated);
    expect(generateCssVars(fixtureBrand, 'dark')['--color-header-action']).toBe(fixtureBrand.darkColors.primary);
    expect(toThemeStylesheet(fixtureBrand).split('--color-header:')).toHaveLength(3);
  });
});

describe('toThemeStylesheet', () => {
  it('emits both mode selectors, every variable name, and color-scheme in each block', () => {
    assertBrand(fixtureBrand, 'fixture');
    const css = toThemeStylesheet(fixtureBrand);

    expect(css).toContain(':root, :root[data-theme="light"] {');
    expect(css).toContain(':root[data-theme="dark"] {');
    expect(css).toContain('color-scheme: light;');
    expect(css).toContain('color-scheme: dark;');

    for (const token of COLOR_TOKENS) {
      // Match the declaration exactly (`<varName>:`), not as a substring of a
      // longer variable name — e.g. `--color-surface:` must not also count
      // `--color-surface-muted:` or `--color-surface-elevated:`.
      const declaration = `${colorVarName(token)}:`;
      const occurrences = css.split(declaration).length - 1;
      expect(occurrences, `${declaration} should appear once per mode block`).toBe(2);
    }

    // --radius / --font-family belong only in the light (first) block — the dark
    // block only overrides colours, per the design doc.
    expect(css.match(/--radius:/g)).toHaveLength(1);
    expect(css.match(/--font-family:/g)).toHaveLength(1);
  });

  it('reflects each mode\'s primary for the fixture brand', () => {
    assertBrand(fixtureBrand, 'fixture');
    const dark = toThemeStylesheet(fixtureBrand).split(':root[data-theme="dark"]')[1] ?? '';
    expect(dark).toContain('--color-primary: #89ABCD;');
  });
});
