/** T-2301 D4: the fonts a brand may use. Adding one = one entry here plus its bundled `@fontsource` package. */
export const BRAND_FONTS = {
  figtree: { id: 'figtree', label: 'Figtree', css: "'Figtree Variable', Figtree, system-ui, sans-serif" },
  inter: { id: 'inter', label: 'Inter', css: "'Inter Variable', Inter, system-ui, sans-serif" },
  system: {
    id: 'system',
    label: 'System default',
    css: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', sans-serif",
  },
} as const;

export type BrandFontId = keyof typeof BRAND_FONTS;

export const BRAND_FONT_STACKS: readonly string[] = Object.values(BRAND_FONTS).map((f) => f.css);

export function isAllowedBrandFont(fontFamily: string): boolean {
  return BRAND_FONT_STACKS.includes(fontFamily);
}
