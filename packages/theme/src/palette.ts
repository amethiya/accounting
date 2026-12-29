import type { Brand } from './brand.js';
import { contrastRatio } from './contrast.js';
import type { ColorToken } from './tokens/semantic.js';

/**
 * One theme colour in, a whole palette out. Every token that carries the brand's hue is worked out from the
 * chosen colour; status colours (success, warning, danger, info), the other chart colours, font and corners stay.
 * In dark mode the page, cards, menu and text are a neutral slate, and only the accents follow the chosen colour.
 *
 * Colours are handled as OKLCH: lightness (0 to 1), chroma (how strong) and hue (0 to 360). Two colours with the
 * same lightness look equally bright, so a palette that is easy to read in green is easy to read in blue.
 */

/** Ready-made choices for the theme colour setting. The first is the shipped look. */
export const THEME_COLORS = [
  { id: 'evergreen', value: '#0B6B4F' },
  { id: 'blue', value: '#1D4ED8' },
  { id: 'navy', value: '#1E3A6E' },
  { id: 'teal', value: '#0F766E' },
  { id: 'purple', value: '#6D28D9' },
  { id: 'plum', value: '#86285F' },
  { id: 'brown', value: '#7A4A1E' },
  { id: 'graphite', value: '#3F4A56' },
] as const;

/**
 * Ready-made combinations a person can choose for their own screen: the main colour, a quiet second colour, the menu,
 * and what the main and second colour become in dark mode. Picked by the PO on 2026-12-29 (T-7003). The ids are saved in people's browsers.
 */
export const COLOR_COMBINATIONS = [
  { id: 'navyBrass', main: '#1F3A5F', second: '#C2A15C', menu: '#14263F', darkMain: '#8FB0DA', darkSecond: '#C2A15C' },
  { id: 'steelSilver', main: '#456785', second: '#BCC8D3', menu: '#22313F', darkMain: '#9DBAD6', darkSecond: '#6D757E' },
  { id: 'charcoalIce', main: '#3A4652', second: '#9DB9CF', menu: '#1E252C', darkMain: '#A9BCCD', darkSecond: '#5D6D7B' },
  { id: 'tealSand', main: '#2A5F5D', second: '#CDB78A', menu: '#173836', darkMain: '#7FBDB8', darkSecond: '#CDB78A' },
  { id: 'prussianSky', main: '#1D4E74', second: '#A5C4DB', menu: '#112F47', darkMain: '#84B4DA', darkSecond: '#617382' },
  { id: 'burgundyStone', main: '#68303D', second: '#C9B8A5', menu: '#331A21', darkMain: '#D9A0AB', darkSecond: '#746D66' },
  { id: 'indigoMist', main: '#454B78', second: '#B7BCD9', menu: '#242845', darkMain: '#AAB0E0', darkSecond: '#6B6F81' },
  { id: 'espressoChampagne', main: '#5C483A', second: '#D3BF9F', menu: '#2E241D', darkMain: '#D2B595', darkSecond: '#797063' },
  { id: 'harbourCopper', main: '#2C566B', second: '#C0906F', menu: '#17303D', darkMain: '#86B6CC', darkSecond: '#C0906F' },
  { id: 'plumPearl', main: '#594A63', second: '#CBC1D1', menu: '#2C2432', darkMain: '#C3AED0', darkSecond: '#75717D' },
] as const;

export type ColorCombination = (typeof COLOR_COMBINATIONS)[number];

interface Oklch {
  l: number;
  c: number;
  h: number;
}

type Shade = readonly [lightness: number, chroma: number];

/** Tokens that are a fixed lightness with a touch of the brand's hue. Chroma is for a strong brand colour. */
const LIGHT: Partial<Record<ColorToken, Shade>> = {
  background: [0.971, 0.004],
  surfaceMuted: [0.953, 0.008],
  border: [0.909, 0.011],
  borderStrong: [0.585, 0.021],
  text: [0.231, 0.023],
  textMuted: [0.433, 0.026],
  textSubtle: [0.514, 0.023],
  primarySubtle: [0.945, 0.021],
  sidebar: [0.276, 0.042],
  sidebarForeground: [0.946, 0.012],
  sidebarMuted: [0.759, 0.031],
  sidebarHover: [0.333, 0.05],
  sidebarActive: [0.385, 0.055],
  sidebarBorder: [0.356, 0.049],
};

/** The hue of the dark look's greys: a cool slate, the same for every brand, so the brand's colour stays an accent. */
const SLATE = 258;

// Dark is neutral: a deep slate page, clearly lighter cards, and the menu and top bar as one quiet frame.
// Only these carry the brand's hue; everything in DARK_NEUTRAL is slate.
const DARK: Partial<Record<ColorToken, Shade>> = {
  primaryForeground: [0.2, 0.035],
  primarySubtle: [0.29, 0.036],
  sidebarActive: [0.29, 0.036],
};

const DARK_NEUTRAL: Partial<Record<ColorToken, Shade>> = {
  background: [0.178, 0.01],
  surface: [0.222, 0.012],
  surfaceMuted: [0.252, 0.014],
  surfaceElevated: [0.278, 0.016],
  border: [0.335, 0.017],
  borderStrong: [0.585, 0.022],
  text: [0.935, 0.005],
  textMuted: [0.775, 0.014],
  textSubtle: [0.7, 0.017],
  sidebar: [0.205, 0.012],
  sidebarForeground: [0.875, 0.009],
  sidebarMuted: [0.69, 0.017],
  sidebarHover: [0.26, 0.015],
  sidebarBorder: [0.3, 0.016],
};

/** The chroma the tables above were tuned for: a greyer brand colour gives greyer neutrals. */
const FULL_CHROMA = 0.1;
const READABLE = 4.5;
const WHITE = '#FFFFFF';

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toGamma = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

function hexToOklch(hex: string): Oklch {
  const int = Number.parseInt(hex.slice(1), 16);
  const [r, g, b] = [int >> 16, (int >> 8) & 255, int & 255].map((v) => toLinear(v / 255)) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return {
    l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    c: Math.hypot(a, bb),
    h: (Math.atan2(bb, a) * 180) / Math.PI,
  };
}

/** Null when the screen cannot show the colour. */
function toRgb({ l, c, h }: Oklch): number[] | null {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const rgb = [
    4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
    -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
    -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S,
  ];
  return rgb.every((v) => v > -0.001 && v < 1.001) ? rgb.map((v) => Math.min(1, Math.max(0, toGamma(Math.max(0, v))))) : null;
}

/** The nearest colour a screen can show: same lightness and hue, less strong when needed. */
function oklchToHex(color: Oklch): string {
  let { c } = color;
  let rgb = toRgb(color);
  while (!rgb && c > 0) {
    c = Math.max(0, c - 0.004);
    rgb = toRgb({ ...color, c });
  }
  return `#${(rgb ?? [0, 0, 0]).map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

/** Moves a colour lighter or darker until it is readable on every given background. */
function readableOn(color: Oklch, backgrounds: string[], direction: 1 | -1): Oklch {
  let next = color;
  const room = () => (direction === 1 ? next.l < 0.98 : next.l > 0.05);
  while (room() && backgrounds.some((bg) => contrastRatio(oklchToHex(next), bg) < READABLE)) {
    next = { ...next, l: next.l + direction * 0.005 };
  }
  return next;
}

/** The same brand in another colour. `hex` is `#RRGGBB`; a colour too pale to carry white text is darkened. */
export function withThemeColor<T extends Pick<Brand, 'colors' | 'darkColors'>>(brand: T, hex: string): T {
  const main = hexToOklch(hex);
  const strength = Math.min(1, main.c / FULL_CHROMA);
  const shades = (table: Partial<Record<ColorToken, Shade>>) =>
    Object.fromEntries(Object.entries(table).map(([token, [l, c]]) => [token, oklchToHex({ l, c: c * strength, h: main.h })]));

  const light = shades(LIGHT);
  const lightMain = readableOn(main, [WHITE, light['primarySubtle'] ?? WHITE], -1);
  const primary = lightMain === main ? hex.toUpperCase() : oklchToHex(lightMain);

  const slate = Object.fromEntries(Object.entries(DARK_NEUTRAL).map(([token, [l, c]]) => [token, oklchToHex({ l, c, h: SLATE })]));
  const dark = { ...slate, ...shades(DARK) };
  const darkMain = readableOn({ l: 0.73, c: Math.min(main.c * 1.35, 0.13), h: main.h }, [dark['surface'], dark['primarySubtle'], dark['primaryForeground']] as string[], 1);
  const darkPrimary = oklchToHex(darkMain);

  return {
    ...brand,
    colors: {
      ...brand.colors,
      ...light,
      surface: WHITE,
      surfaceElevated: WHITE,
      primary,
      primaryHover: oklchToHex({ ...lightMain, l: lightMain.l - 0.07 }),
      primaryForeground: WHITE,
      ring: primary,
      sidebarActiveForeground: WHITE,
      chart1: primary,
    },
    darkColors: {
      ...brand.darkColors,
      ...dark,
      primary: darkPrimary,
      primaryHover: oklchToHex({ ...darkMain, l: darkMain.l + 0.06 }),
      ring: darkPrimary,
      sidebarActiveForeground: WHITE,
      chart1: darkPrimary,
    },
  };
}

const BLACK = '#000000';
/** A mark on a chart must stand out this much from the card (WCAG, graphics). */
const VISIBLE = 3;

const channels = (hex: string) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)) as [number, number, number];

/** `amount` of 0 is `from`, 1 is `to`. */
function mix(from: string, to: string, amount: number): string {
  const end = channels(to);
  return `#${channels(from)
    .map((v, i) => Math.round(v + ((end[i] ?? v) - v) * amount).toString(16).padStart(2, '0'))
    .join('')}`.toUpperCase();
}

/** The same brand (name, logo, status colours, font) in a ready-made combination. */
export function withColorCombination<T extends Pick<Brand, 'colors' | 'darkColors' | 'accent'>>(brand: T, combination: ColorCombination): T {
  const { main, second, menu, darkMain, darkSecond } = combination;
  const base = withThemeColor(brand, main);
  const dark = base.darkColors;

  let chart2: string = second;
  while (contrastRatio(chart2, WHITE) < VISIBLE) chart2 = mix(chart2, BLACK, 0.03);
  const darkTint = mix(dark.surface, darkMain, 0.17);

  return {
    ...base,
    accent: { color: second, foreground: mix(menu, BLACK, 0.45) },
    colors: {
      ...base.colors,
      sidebar: menu,
      sidebarForeground: mix(menu, WHITE, 0.93),
      sidebarMuted: mix(menu, WHITE, 0.66),
      sidebarHover: mix(menu, WHITE, 0.07),
      sidebarActive: mix(menu, WHITE, 0.14),
      sidebarBorder: mix(menu, WHITE, 0.1),
      chart2,
    },
    darkColors: {
      ...dark,
      primary: darkMain,
      primaryHover: mix(darkMain, WHITE, 0.2),
      primaryForeground: mix(menu, BLACK, 0.4),
      primarySubtle: darkTint,
      ring: darkMain,
      sidebarActive: darkTint,
      chart1: darkMain,
      chart2: darkSecond,
    },
  };
}
