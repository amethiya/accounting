import type { StatementExportAllQuery, StatementExportQuery } from '@books/shared';

import { apiFetchBlob } from './client.js';
import type { BlobDownload } from './client.js';

/**
 * Party-ledger export (T-0404 contract, T-0411 WP-E). Both routes return a
 * file, so they go through `apiFetchBlob`. Nothing here reads the file's
 * contents or touches money.
 */

export function exportStatementParty(partyId: string, query: StatementExportQuery): Promise<BlobDownload> {
  return apiFetchBlob(`/statement/parties/${encodeURIComponent(partyId)}/export`, query);
}

/** `linked` is the Parties page's current filter; it goes out as 'true' / 'false'. */
export function exportAllStatementParties(
  query: Omit<StatementExportAllQuery, 'linked'> & { linked?: boolean | undefined },
): Promise<BlobDownload> {
  return apiFetchBlob('/statement/exports/parties', query);
}
