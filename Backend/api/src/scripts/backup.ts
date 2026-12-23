import { checkBackup, restoreBackup, runBackup } from '../modules/backups/backups.service.js';
import { backupSettings } from '../modules/backups/backups.settings.js';

/**
 * Backups by hand (T-2105); see docs/backups.md.
 *
 *   pnpm backup:run
 *   pnpm backup:check   <file>
 *   pnpm backup:restore <file> <empty folder for uploaded files>     with RESTORE_DATABASE_URL = an empty database
 */
async function main(): Promise<void> {
  const [command, file, folder] = process.argv.slice(2);
  const settings = backupSettings();
  if (!settings) throw new Error('Set BACKUP_PATH and BACKUP_KEY first.');
  if (command === 'run') {
    const done = await runBackup(settings);
    console.warn(`Backup written: ${done.file} (${done.bytes} bytes, ${done.files} uploaded files).`);
  } else if (command === 'check' && file) {
    const found = await checkBackup(file, settings.key);
    console.warn(`The backup is complete: database ${found.databaseBytes} bytes, ${found.files} uploaded files.`);
  } else if (command === 'restore' && file && folder) {
    const databaseUrl = process.env['RESTORE_DATABASE_URL'];
    if (!databaseUrl) throw new Error('Set RESTORE_DATABASE_URL to a new, empty database.');
    const done = await restoreBackup(file, settings.key, { databaseUrl, storageRoot: folder, pgBin: settings.pgBin });
    console.warn(`Restored the database and ${done.files} uploaded files.`);
  } else throw new Error('Use: run | check <file> | restore <file> <folder>');
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
