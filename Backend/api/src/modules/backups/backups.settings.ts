import type { BackupSettings } from './backups.service.js';
import { FILE_STORAGE_ROOT, env } from '../../config/env.js';

/** The backup settings of this server; null while backups are not set up (`BACKUP_PATH` and `BACKUP_KEY`). */
export function backupSettings(): BackupSettings | null {
  if (!env.BACKUP_PATH || !env.BACKUP_KEY) return null;
  return {
    dir: env.BACKUP_PATH,
    key: env.BACKUP_KEY,
    keep: env.BACKUP_KEEP,
    // Row security is forced on tenant tables, so the dump needs a role that may read past it, not the app's own.
    databaseUrl: env.BACKUP_DATABASE_URL ?? env.DATABASE_MIGRATION_URL ?? env.DATABASE_URL,
    storageRoot: FILE_STORAGE_ROOT,
    pgBin: env.PG_BIN_PATH,
  };
}
