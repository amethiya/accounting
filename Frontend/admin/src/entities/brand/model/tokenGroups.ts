import type { ColorToken } from '@books/theme/core';

export type TokenGroupId = 'brand' | 'navigation' | 'surfaces' | 'status' | 'charts';

/** The colour editor's groups (T-2313 D3). Every token of the theme contract appears in exactly one group. */
export const TOKEN_GROUPS: ReadonlyArray<{ id: TokenGroupId; tokens: readonly ColorToken[]; openByDefault: boolean }> = [
  { id: 'brand', openByDefault: true, tokens: ['primary', 'primaryHover', 'primaryForeground', 'primarySubtle', 'ring'] },
  {
    id: 'navigation',
    openByDefault: false,
    tokens: ['sidebar', 'sidebarForeground', 'sidebarMuted', 'sidebarHover', 'sidebarActive', 'sidebarActiveForeground', 'sidebarBorder'],
  },
  {
    id: 'surfaces',
    openByDefault: false,
    tokens: ['background', 'surface', 'surfaceMuted', 'surfaceElevated', 'border', 'borderStrong', 'text', 'textMuted', 'textSubtle', 'overlay'],
  },
  {
    id: 'status',
    openByDefault: false,
    tokens: [
      'success', 'successSubtle', 'successForeground',
      'warning', 'warningSubtle', 'warningForeground',
      'danger', 'dangerSubtle', 'dangerForeground',
      'info', 'infoSubtle', 'infoForeground',
    ],
  },
  { id: 'charts', openByDefault: false, tokens: ['chart1', 'chart2', 'chart3', 'chart4', 'chart5', 'chart6'] },
];

export const BRAND_COPY_LOCALES = ['en', 'hi'] as const;
export type BrandCopyLocale = (typeof BRAND_COPY_LOCALES)[number];
