import { assertBrand } from '@books/theme/core';
import type { Brand } from '@books/theme/core';
import { useColorScheme } from 'react-native';

import { brandFile } from './webShared';

const file: unknown = brandFile;
assertBrand(file, 'default.json');
export const brand: Brand = file;

export type Colors = Brand['colors'];

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const;
export const radius = Number.parseInt(brand.radius, 10) || 8;
/** Android's recommended smallest touch target. */
export const TOUCH = 48;

export function useTheme(): { colors: Colors; dark: boolean } {
  const dark = useColorScheme() === 'dark';
  return { colors: dark ? brand.darkColors : brand.colors, dark };
}
