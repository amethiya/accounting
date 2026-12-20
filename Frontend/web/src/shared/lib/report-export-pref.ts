import type { ReportExportFormat } from '@books/shared';

/**
 * The remembered report export format (T-1721 D5): `booksERP.web.reportExportFormat.<userId>`, `'xlsx'` or
 * `'pdf'`. Per user; absent, corrupt or unavailable storage falls back to Excel and never throws.
 */
const KEY_PREFIX = 'booksERP.web.reportExportFormat.';

export function readReportExportFormat(userId: string | null): ReportExportFormat {
  if (!userId) return 'xlsx';
  try {
    return window.localStorage.getItem(`${KEY_PREFIX}${userId}`) === 'pdf' ? 'pdf' : 'xlsx';
  } catch {
    return 'xlsx';
  }
}

export function writeReportExportFormat(userId: string | null, format: ReportExportFormat): void {
  if (!userId) return;
  try {
    window.localStorage.setItem(`${KEY_PREFIX}${userId}`, format);
  } catch {
    // Storage unavailable: the choice just won't survive a reload.
  }
}
