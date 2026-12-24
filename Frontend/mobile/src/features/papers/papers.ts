import { PORTAL_FILES_PER_UPLOAD, PORTAL_UPLOAD_MAX_BYTES, PORTAL_UPLOAD_TYPES } from '@books/shared';
import type { PortalUploadStatus, PortalUploadView, PracticeUploadView } from '@books/shared';
import type { InfiniteData, QueryClient } from '@tanstack/react-query';

import type { AppKey, Params } from '../../shared/i18n';
import type { PickedFile } from '../../shared/lib/files';
import type { Tone } from '../../shared/ui';

export type Paper = PortalUploadView | PracticeUploadView;
export const paperTone: Record<PortalUploadStatus, Tone> = { new: 'info', done: 'success', resend: 'warning' };
export const MAX_MB = PORTAL_UPLOAD_MAX_BYTES / 1024 / 1024;

const pad = (n: number) => String(n).padStart(2, '0');
/** This month and the ones before it, newest first, as `YYYY-MM`. */
export function lastMonths(count: number, today = new Date()): string[] {
  return Array.from({ length: count }, (_, i) => {
    const month = new Date(today.getFullYear(), today.getMonth() - i, 1);
    return `${month.getFullYear()}-${pad(month.getMonth() + 1)}`;
  });
}

const extensionOf = (name: string) => /\.[^.]+$/.exec(name)?.[0].toLowerCase() ?? '';

/** The same checks as the server's, so nobody waits for a long upload that is then refused. */
export function problemWith(files: readonly PickedFile[]): { key: AppKey; params?: Params } | null {
  if (files.length === 0) return { key: 'send.pickFiles' };
  if (files.length > PORTAL_FILES_PER_UPLOAD) return { key: 'send.fileCount', params: { max: PORTAL_FILES_PER_UPLOAD } };
  for (const { name, size } of files) {
    if (!(PORTAL_UPLOAD_TYPES.extensions as readonly string[]).includes(extensionOf(name))) return { key: 'send.fileType', params: { name } };
    if (size === 0) return { key: 'send.fileEmpty', params: { name } };
    if (size > PORTAL_UPLOAD_MAX_BYTES) return { key: 'send.fileTooLarge', params: { name, max: MAX_MB } };
  }
  return null;
}

/** The server has no address for one paper alone, so its screen reads it from the list it was opened from. */
export function paperInLists(client: QueryClient, id: string): Paper | undefined {
  for (const [, data] of client.getQueriesData<InfiniteData<{ data?: Paper[] }>>({ predicate: (q) => q.queryKey.includes('paperList') })) {
    const found = data?.pages.flatMap((p) => p.data ?? []).find((p) => p.id === id);
    if (found) return found;
  }
  return undefined;
}
