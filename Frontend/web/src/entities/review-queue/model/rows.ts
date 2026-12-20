import type { QueueItemView } from '@books/shared';

/** A document with no warnings (Q-REV-09 A: only these may be approved in bulk). */
export const isCleanRow = (row: Pick<QueueItemView, 'warningCodes'>): boolean => row.warningCodes.length === 0;

/**
 * Why a row cannot be part of a bulk approval, or null when it can. The reason is a key in
 * `review:inbox.bulk.unselectable.*`; the server re-checks every item, this only keeps the box from being offered.
 */
export function bulkBlocker(row: QueueItemView): 'state' | 'warnings' | 'noAuthority' | null {
  if (row.state !== 'submitted') return 'state';
  if (!row.canApprove) return 'noAuthority';
  if (!isCleanRow(row)) return 'warnings';
  return null;
}

export const BULK_SELECTION_CAP = 500;
export const BULK_CHUNK_SIZE = 100;
