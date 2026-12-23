import { BRAND_FONTS, isValidBrandColor } from '@books/shared';
import type { BrandDetail, BrandUpdateRequest } from '@books/shared';
import { contrastViolations } from '@books/theme/contrast';
import { BRAND_STRING_KEYS, COLOR_TOKENS } from '@books/theme/core';
import type { Brand, BrandStringKey, ColorToken } from '@books/theme/core';
import { withThemeColor } from '@books/theme/palette';

import { TOKEN_GROUPS } from './tokenGroups.js';

export type ThemeModeId = 'light' | 'dark';
export type CopyStrings = Partial<Record<BrandStringKey, string>>;

/** The editable form state of one brand: everything `PUT /branding/brands/:id` takes, flattened for inputs. */
export interface BrandDraft {
  name: string;
  logo: string;
  radius: string;
  fontFamily: string;
  defaultLocale: string | undefined;
  colors: Record<string, string>;
  darkColors: Record<string, string>;
  /** Every locale of the brand, so locales this screen does not edit are sent back untouched. */
  strings: Record<string, CopyStrings>;
  supportEmail: string;
  supportPhone: string;
  supportUrl: string;
  emailSenderName: string;
  emailFooter: string;
  pdfFooter: string;
  showPoweredBy: boolean;
}

export function toDraft(detail: BrandDetail): BrandDraft {
  const b = detail.brand;
  return {
    name: b.name,
    logo: b.logo,
    radius: b.radius,
    fontFamily: b.fontFamily,
    defaultLocale: b.defaultLocale,
    colors: { ...b.colors },
    darkColors: { ...b.darkColors },
    strings: structuredClone((b.strings ?? {}) as Record<string, CopyStrings>),
    supportEmail: detail.supportEmail ?? '',
    supportPhone: detail.supportPhone ?? '',
    supportUrl: detail.supportUrl ?? '',
    emailSenderName: detail.emailSenderName ?? '',
    emailFooter: detail.emailFooter ?? '',
    pdfFooter: detail.pdfFooter ?? '',
    showPoweredBy: detail.showPoweredBy,
  };
}

/** The brand in the shape the theme package reads (generateCssVars, contrastViolations). */
export function draftToBrand(draft: BrandDraft): Brand {
  const strings: Record<string, CopyStrings> = {};
  for (const [locale, bundle] of Object.entries(draft.strings)) {
    const kept = Object.fromEntries(Object.entries(bundle).filter(([, v]) => typeof v === 'string' && v.trim() !== ''));
    if (Object.keys(kept).length > 0) strings[locale] = kept as CopyStrings;
  }
  const brand: Brand = {
    name: draft.name.trim(),
    logo: draft.logo,
    radius: draft.radius,
    fontFamily: draft.fontFamily,
    colors: draft.colors as Record<ColorToken, string>,
    darkColors: draft.darkColors as Record<ColorToken, string>,
  };
  if (draft.defaultLocale) brand.defaultLocale = draft.defaultLocale;
  if (Object.keys(strings).length > 0) brand.strings = strings;
  return brand;
}

/** Both modes of the draft in the colours worked out from one theme colour. */
export function recolourDraft(draft: BrandDraft, hex: string): BrandDraft {
  return { ...draft, ...withThemeColor({ colors: draft.colors, darkColors: draft.darkColors } as Pick<Brand, 'colors' | 'darkColors'>, hex) };
}

export function toUpdateBody(draft: BrandDraft, version: number): BrandUpdateRequest {
  return {
    version,
    brand: draftToBrand(draft) as unknown as BrandUpdateRequest['brand'],
    supportEmail: draft.supportEmail.trim() || null,
    supportPhone: draft.supportPhone.trim() || null,
    supportUrl: draft.supportUrl.trim() || null,
    emailSenderName: draft.emailSenderName.trim(),
    emailFooter: draft.emailFooter.trim() || null,
    pdfFooter: draft.pdfFooter.trim() || null,
    showPoweredBy: draft.showPoweredBy,
  };
}

export function isDraftDirty(a: BrandDraft, b: BrandDraft): boolean {
  return JSON.stringify(a) !== JSON.stringify(b);
}

export function colorsOf(draft: BrandDraft, mode: ThemeModeId): Record<string, string> {
  return mode === 'light' ? draft.colors : draft.darkColors;
}

/** Tokens whose value is not a valid colour for its kind (`#RRGGBB`, or `rgba()` for the overlay). */
export function invalidColorTokens(draft: BrandDraft, mode: ThemeModeId): ColorToken[] {
  const colors = colorsOf(draft, mode);
  return COLOR_TOKENS.filter((token) => !isValidBrandColor(token, colors[token] ?? ''));
}

export interface PairViolation {
  mode: ThemeModeId;
  fg: ColorToken;
  bg: ColorToken;
  ratio: number;
  min: number;
}

/**
 * WCAG pair failures for one mode (T-2313 D4). A token that is not yet a valid hex (mid-typing) is read as the
 * saved value, so the check never throws on a half-typed colour; the invalid input is flagged separately.
 */
export function modeViolations(draft: BrandDraft, saved: BrandDraft, mode: ThemeModeId): PairViolation[] {
  const current = colorsOf(draft, mode);
  const fallback = colorsOf(saved, mode);
  const merged: Record<string, string> = {};
  for (const token of COLOR_TOKENS) {
    const value = current[token] ?? '';
    merged[token] = isValidBrandColor(token, value) ? value : (fallback[token] ?? value);
  }
  const brand = {
    ...draftToBrand(draft),
    colors: mode === 'light' ? merged : draft.colors,
    darkColors: mode === 'dark' ? merged : draft.darkColors,
  } as Brand;
  return contrastViolations(brand, mode).map((v) => ({ mode, fg: v.fg, bg: v.bg, ratio: v.ratio, min: v.min }));
}

export function copyKeys(): readonly BrandStringKey[] {
  return BRAND_STRING_KEYS;
}

export function fontOptionIds(): string[] {
  return Object.keys(BRAND_FONTS);
}

export function fontIdOf(fontFamily: string): string {
  return Object.values(BRAND_FONTS).find((f) => f.css === fontFamily)?.id ?? 'inter';
}

export function groupOfToken(token: string): string | undefined {
  return TOKEN_GROUPS.find((g) => (g.tokens as readonly string[]).includes(token))?.id;
}
