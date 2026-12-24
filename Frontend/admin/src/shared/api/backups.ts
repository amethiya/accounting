import { backupOverview } from '@books/shared';
import type { BackupOverview } from '@books/shared';

import { apiFetch } from './client.js';

/** T-6001: the server's backups. Starting one, or a check, answers with the page as it now is; the work runs on. */
export async function getBackups(signal?: AbortSignal): Promise<BackupOverview> {
  return backupOverview.parse(await apiFetch<unknown>('/platform/backups', signal ? { signal } : {}));
}

export async function startBackup(): Promise<BackupOverview> {
  return backupOverview.parse(await apiFetch<unknown>('/platform/backups', { method: 'POST' }));
}

export async function checkBackup(name: string): Promise<BackupOverview> {
  return backupOverview.parse(await apiFetch<unknown>(`/platform/backups/${encodeURIComponent(name)}/check`, { method: 'POST' }));
}
