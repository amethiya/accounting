import type { Brand } from '@books/theme/core';
import { useColorScheme } from 'react-native';

import { shippedBrand, useBrand } from './brand/store';

export type Colors = Brand['colors'];

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const;
export const radius = Number.parseInt(shippedBrand.radius, 10) || 8;
/** Android's recommended smallest touch target. */
export const TOUCH = 48;

export function useTheme(): { colors: Colors; dark: boolean } {
  const dark = useColorScheme() === 'dark';
  const brand = useBrand((s) => s.brand);
  return { colors: dark ? brand.darkColors : brand.colors, dark };
}
