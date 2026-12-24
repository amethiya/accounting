/** T-2301 D3: colour and radius rules for a brand. `contrastRatio` parses hex only, so every token is `#RRGGBB`, except `overlay`. */
export const BRAND_RADII = ['0px', '2px', '4px', '6px', '8px', '12px'] as const;

const HEX = /^#[0-9a-fA-F]{6}$/;
const RGBA = /^rgba\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d*\.?\d+)\s*\)$/;

export function isHexColor(value: string): boolean {
  return HEX.test(value);
}

export function isRgbaColor(value: string): boolean {
  const m = RGBA.exec(value);
  if (!m) return false;
  const [r, g, b, a] = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
  return r <= 255 && g <= 255 && b <= 255 && a >= 0 && a <= 1;
}

/** Whether `value` is a valid colour for `token`: `overlay` is rgba(), everything else is `#RRGGBB`. */
export function isValidBrandColor(token: string, value: string): boolean {
  return token === 'overlay' ? isRgbaColor(value) : isHexColor(value);
}

export function isAllowedBrandRadius(radius: string): boolean {
  return (BRAND_RADII as readonly string[]).includes(radius);
}
