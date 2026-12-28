import type { Brand } from '@books/theme/core';

import { shippedBrand, useBrand } from './brand/store';

export type Colors = Brand['colors'];

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const;
export const radius = Number.parseInt(shippedBrand.radius, 10) || 8;
/** Android's recommended smallest touch target. */
export const TOUCH = 48;

/** Always the light look, whatever the phone is set to: it is the look the product ships with, and the app has no switch for it. */
export function useTheme(): { colors: Colors } {
  return { colors: useBrand((s) => s.brand).colors };
}
