import { describe, expect, it } from 'vitest';

import { fixtureBrand } from './__fixtures__/fixtureBrand.js';
import { contrastRatio, contrastViolations } from './contrast.js';
import { THEME_COLORS, withThemeColor } from './palette.js';

const HEX = /^#[0-9A-F]{6}$/;
const STATUS = ['success', 'warning', 'danger', 'info'] as const;
/** Every hue, plus colours that are too pale, too dark or grey. */
const HUES = ['#FF0000', '#FF8800', '#FFEE00', '#66DD00', '#00CC88', '#00BBEE', '#0044FF', '#8800FF', '#FF00AA', '#FFFFFF', '#000000', '#888888'];

/** Only the pairs that use a colour this function sets; a brand's own status colours are its own matter. */
const ownViolations = (hex: string, mode: 'light' | 'dark') =>
  contrastViolations(withThemeColor(fixtureBrand, hex), mode).filter((v) => !STATUS.some((s) => v.fg.startsWith(s) || v.bg.startsWith(s)));

describe('withThemeColor', () => {
  it.each([...THEME_COLORS.map((c) => c.value), ...HUES])('%s is readable in light and dark mode', (hex) => {
    expect(ownViolations(hex, 'light')).toEqual([]);
    expect(ownViolations(hex, 'dark')).toEqual([]);
  });

  it('uses the chosen colour as it is when white text is readable on it', () => {
    const { colors } = withThemeColor(fixtureBrand, '#1d4ed8');
    expect([colors.primary, colors.ring, colors.chart1]).toEqual(['#1D4ED8', '#1D4ED8', '#1D4ED8']);
  });

  it('gives valid colours, keeps status colours and does not change the brand it was given', () => {
    const before = structuredClone(fixtureBrand);
    const next = withThemeColor(fixtureBrand, '#6D28D9');
    for (const [token, value] of [...Object.entries(next.colors), ...Object.entries(next.darkColors)]) {
      if (token !== 'overlay') expect(value.toUpperCase(), token).toMatch(HEX);
    }
    for (const status of STATUS) expect(next.colors[status]).toBe(fixtureBrand.colors[status]);
    expect(fixtureBrand).toEqual(before);
  });

  it('keeps the dark page and cards apart, and neutral whatever the brand colour', () => {
    const { darkColors: dark } = withThemeColor(fixtureBrand, '#0B6B4F');
    const { darkColors: purple } = withThemeColor(fixtureBrand, '#6D28D9');
    const light = (token: 'background' | 'surface' | 'surfaceElevated') => contrastRatio(dark[token], '#000000');
    expect(light('surface') / light('background')).toBeGreaterThan(1.08);
    expect(light('surfaceElevated') / light('surface')).toBeGreaterThan(1.08);
    for (const token of ['background', 'surface', 'sidebar', 'text'] as const) expect(purple[token]).toBe(dark[token]);
    expect(purple.primary).not.toBe(dark.primary);
  });

  it('gives the same result however many colours were tried before', () => {
    const direct = withThemeColor(fixtureBrand, '#0B6B4F');
    const roundabout = withThemeColor(withThemeColor(withThemeColor(fixtureBrand, '#888888'), '#1D4ED8'), '#0B6B4F');
    expect(roundabout).toEqual(direct);
  });
});
