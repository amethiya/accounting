import type { StatementExportFormat } from '@books/shared';

/**
 * The remembered party-ledger export format (T-0411 WP-E). This is the ONLY
 * new `localStorage` key WP-E adds: `booksERP.web.statementExportFormat.<userId>`,
 * holding `'xlsx'` or `'csv'`. Per user, so a shared browser keeps each
 * person's choice. Absent, corrupt or unavailable storage falls back to Excel
 * and never throws.
 */
const KEY_PREFIX = 'booksERP.web.statementExportFormat.';

export function readExportFormat(userId: string | null): StatementExportFormat {
  if (!userId) return 'xlsx';
  try {
    return window.localStorage.getItem(`${KEY_PREFIX}${userId}`) === 'csv' ? 'csv' : 'xlsx';
  } catch {
    return 'xlsx';
  }
}

export function writeExportFormat(userId: string | null, format: StatementExportFormat): void {
  if (!userId) return;
  try {
    window.localStorage.setItem(`${KEY_PREFIX}${userId}`, format);
  } catch {
    // Storage unavailable: the choice just won't survive a reload.
  }
}
