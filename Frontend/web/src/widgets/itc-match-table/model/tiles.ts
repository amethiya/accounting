import type { ItcMatchStatus } from '@books/shared';

export type ItcTileKey = 'matched' | 'review' | 'missing' | 'notInBooks' | 'ignored';

/** Which statuses each tile stands for; a tile click filters the table to them (T-1913 D4). */
export const ITC_TILE_STATUSES: Record<ItcTileKey, readonly ItcMatchStatus[]> = {
  matched: ['matched', 'matched_manual'],
  review: ['mismatch', 'probable'],
  missing: ['books_only'],
  notInBooks: ['portal_only'],
  ignored: ['ignored'],
};
