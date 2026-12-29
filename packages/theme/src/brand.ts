import { COLOR_TOKENS, type ColorToken } from './tokens/semantic.js';

/**
 * The shape of a brand file. Values only — a brand may never contain component code
 * or logic (HANDOFF §7.1). Adding a white-label partner is one JSON file, nothing else.
 */
export interface Brand {
  /** Display name, used in titles, emails and PDF footers. */
  name: string;
  /** Path or URL to the logo asset. */
  logo: string;
  /** Light-mode values. */
  colors: Record<ColorToken, string>;
  /**
   * Dark-mode values for the same token set (T-0311 D1). Every brand file is
   * required to supply it — `assertBrand` fails loudly if any token in `COLOR_TOKENS` (40) is
   * missing here, exactly as it does for `colors`. Required in the type (restored by
   * T-0311 WP-F — it was typed optional only to spare `Frontend/admin`'s pre-WP-F test
   * fixture, which now supplies a real `darkColors` set too).
   */
  darkColors: Record<ColorToken, string>;
  /** A second colour, set only by a ready-made combination (`withColorCombination`), never by a brand file. */
  accent?: { color: string; foreground: string };
  /** Base corner radius. Every radius in the system is derived from this. */
  radius: string;
  fontFamily: string;
  /** Locale used when the user has no stored preference. Defaults to `en`. */
  defaultLocale?: string;
  /** Partner copy overrides, by locale then key. Merged over the `brand` namespace. */
  strings?: Partial<Record<string, Partial<Record<BrandStringKey, string>>>>;
}

/** The brand copy a partner may override from its brand file (T-0501 section E). */
export const BRAND_STRING_KEYS = [
  'tagline',
  'loginHeadline',
  'loginSubheadline',
  'supportLine',
  'footerText',
] as const;
export type BrandStringKey = (typeof BRAND_STRING_KEYS)[number];

type ThemeMode = 'light' | 'dark';

function assertColorSet(
  colors: Partial<Record<ColorToken, string>> | undefined,
  source: string,
  mode: ThemeMode,
  fieldName: 'colors' | 'darkColors',
): asserts colors is Record<ColorToken, string> {
  if (typeof colors !== 'object' || colors === null) {
    throw new Error(`Brand "${source}" is missing "${fieldName}" (${mode} mode).`);
  }
  for (const token of COLOR_TOKENS) {
    if (typeof colors[token] !== 'string' || colors[token] === '') {
      throw new Error(`Brand "${source}" is missing colour "${token}" in ${mode} mode.`);
    }
  }
}

function assertBrandStrings(strings: unknown, source: string): void {
  if (strings === undefined) return;
  if (typeof strings !== 'object' || strings === null || Array.isArray(strings)) {
    throw new Error(`Brand "${source}" has invalid "strings": expected an object keyed by locale.`);
  }
  for (const [locale, bundle] of Object.entries(strings)) {
    if (typeof bundle !== 'object' || bundle === null || Array.isArray(bundle)) {
      throw new Error(`Brand "${source}" has invalid "strings.${locale}": expected an object.`);
    }
    for (const [key, value] of Object.entries(bundle)) {
      if (!(BRAND_STRING_KEYS as readonly string[]).includes(key)) {
        throw new Error(`Brand "${source}" has unknown string key "strings.${locale}.${key}".`);
      }
      if (typeof value !== 'string') {
        throw new Error(`Brand "${source}" has a non-string value for "strings.${locale}.${key}".`);
      }
    }
  }
}

/** Narrow an unknown JSON import to a Brand, failing loudly rather than rendering half-styled.
 * Validates both `colors` and `darkColors` fully against every token in `COLOR_TOKENS`, naming
 * the file, the mode and the missing token in the thrown message (T-0311 AC1). */
export function assertBrand(value: unknown, source: string): asserts value is Brand {
  if (typeof value !== 'object' || value === null) {
    throw new Error(`Brand "${source}" is not an object.`);
  }
  const brand = value as Partial<Brand>;
  for (const key of ['name', 'logo', 'radius', 'fontFamily'] as const) {
    if (typeof brand[key] !== 'string' || brand[key] === '') {
      throw new Error(`Brand "${source}" is missing "${key}".`);
    }
  }
  if (brand.defaultLocale !== undefined && (typeof brand.defaultLocale !== 'string' || brand.defaultLocale === '')) {
    throw new Error(`Brand "${source}" has an invalid "defaultLocale".`);
  }
  assertBrandStrings(brand.strings, source);
  assertColorSet(brand.colors, source, 'light', 'colors');
  assertColorSet(brand.darkColors, source, 'dark', 'darkColors');
}
