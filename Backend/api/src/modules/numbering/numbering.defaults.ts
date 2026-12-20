import { SERIES_KEYS } from '@books/shared';

/**
 * Default series (T-0801 D14), derived from the shared `SERIES_KEYS` registry
 * (T-0902 D3) so the two cannot drift. Sales/purchase document series are added
 * to the registry by M5/M6; a caller may still pass its own defaults to `allocate`.
 */
export interface SeriesDefaults {
  prefix: string;
  padWidth: number;
}

export const DEFAULT_SERIES: Readonly<Record<string, SeriesDefaults>> = Object.fromEntries(
  SERIES_KEYS.map((s) => [s.key, { prefix: s.defaultPrefix, padWidth: s.defaultPadWidth }]),
);
