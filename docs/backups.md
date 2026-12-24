# Backups

The server can write one encrypted backup file every night at 01:30 (India time). It holds the whole database and every uploaded file. It leaves out the outgoing mail folder, because that holds one-time sign-in links.

## Turn it on

Add these to `.env` and restart the API.

| Setting | Meaning |
|---|---|
| `BACKUP_PATH` | Full path of the folder for the backups. Use another disk, or a folder that is copied off this machine. |
| `BACKUP_KEY` | The secret that locks the backups, 32 characters or more. Make one with `openssl rand -base64 48`. |
| `BACKUP_KEEP` | How many to keep. Default 14. |
| `BACKUP_DATABASE_URL` | Only if `DATABASE_MIGRATION_URL` is not a superuser or `BYPASSRLS` role. Without that right the dump fails, because row security is forced on company tables. |
| `PG_BIN_PATH` | Only if `pg_dump` and `pg_restore` are not on the PATH. They must be as new as the database server or newer. |

**Keep a copy of `BACKUP_KEY` somewhere else.** If it is lost, no backup can be opened, by anyone. After a change of key, old backups still need the old key.

A backup is read back in full before older ones are removed. A failed night is written to the API log as `backup: FAILED` and leaves the older backups alone.

## From the admin portal

**Platform > Backups** shows the last run, the next one and the files on the server. People who can change platform settings can make a backup now, or check that a file can be opened. Turning backups on and restoring are done on the server, as described here.

## By hand

Run these in `Backend/api`.

```
pnpm backup:run
pnpm backup:check /backups/books-20261223-013000.bkp
```

## Restore

A restore only goes into a new, empty database and a new, empty folder. It never writes over live books.

1. Create an empty database. On a new database server, first create the app's own role: `CREATE ROLE books_app LOGIN PASSWORD '...'`.
2. Run the restore as a superuser role:
   ```
   RESTORE_DATABASE_URL=postgres://owner:secret@host:5432/books_new pnpm backup:restore <file> /data/files_new
   ```
3. Point `DATABASE_URL`, `DATABASE_MIGRATION_URL` and `FILE_STORAGE_PATH` at the restored copy, start the API, and check a trial balance.

Try a restore once every few months. A backup nobody has restored is only a hope.
