import { spawn } from 'node:child_process';
import { createReadStream, createWriteStream } from 'node:fs';
import { lstat, mkdir, open, opendir, readdir, rename, rm, stat } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { finished, pipeline } from 'node:stream/promises';
import pg from 'pg';

import { drain, pack, unpack } from './backups.archive.js';
import type { ArchiveEntry } from './backups.archive.js';
import { decrypt, encrypt } from './backups.crypto.js';

/**
 * Whole-system backups for whoever runs the server (T-2105): one encrypted file with the database and every uploaded file,
 * written to a folder on this machine. Nothing readable touches the disk on the way out. Not a company feature: a company
 * takes its own books out with `/exports/books`.
 */
export interface BackupSettings {
  dir: string;
  key: string;
  keep: number;
  databaseUrl: string;
  storageRoot: string;
  /** The folder with `pg_dump` and `pg_restore`; empty = found on the PATH. */
  pgBin?: string | undefined;
}

const DATABASE_ENTRY = 'database.dump';
const FILES = 'files/';
const NAME = /^books-\d{8}-\d{6}\.bkp$/;
const PARTIAL = /^books-\d{8}-\d{6}\.bkp\.partial$/;
/** Outgoing mail holds one-time sign-in and invitation links. They must not live on in a backup. */
const LEFT_OUT = new Set(['mail-outbox']);

const tool = (settings: Pick<BackupSettings, 'pgBin'>, name: string): string => (settings.pgBin ? join(settings.pgBin, name) : name);

/** The connection goes in the environment: a command line can be read by every user of the machine. */
function pgEnv(url: string): NodeJS.ProcessEnv {
  const u = new URL(url);
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PGHOST: u.hostname,
    PGPORT: u.port || '5432',
    PGUSER: decodeURIComponent(u.username),
    PGPASSWORD: decodeURIComponent(u.password),
    PGDATABASE: decodeURIComponent(u.pathname.slice(1)),
  };
  const ssl = u.searchParams.get('sslmode');
  if (ssl) env['PGSSLMODE'] = ssl;
  return env;
}

/** Settles when the program ends; its own last words are the error message. */
function watch(child: ReturnType<typeof spawn>, name: string): Promise<void> {
  let errors = '';
  child.stderr?.on('data', (d: Buffer) => {
    errors = (errors + d.toString('utf8')).slice(-2000);
  });
  const exit = new Promise<void>((done, fail) => {
    child.on('error', (e: NodeJS.ErrnoException) => fail(new Error(e.code === 'ENOENT' ? `${name} was not found. Install the PostgreSQL client tools or set PG_BIN_PATH.` : `${name} could not start: ${e.message}`)));
    child.on('close', (code) => (code === 0 ? done() : fail(new Error(`${name} failed (${code ?? 'stopped'}): ${errors.trim()}`))));
  });
  // Awaited later; until then a failure must not count as unhandled.
  exit.catch(() => undefined);
  return exit;
}

async function* dumpDatabase(settings: BackupSettings): AsyncGenerator<Buffer> {
  const child = spawn(tool(settings, 'pg_dump'), ['--format=custom', '--no-password'], { env: pgEnv(settings.databaseUrl), stdio: ['ignore', 'pipe', 'pipe'] });
  const exit = watch(child, 'pg_dump');
  try {
    for await (const piece of child.stdout) yield piece as Buffer;
    await exit;
  } finally {
    if (child.exitCode === null) child.kill();
  }
}

async function* walk(root: string, skip: ReadonlySet<string>, folder = root): AsyncGenerator<string> {
  const names = (await readdir(folder, { withFileTypes: true }).catch((e: NodeJS.ErrnoException) => {
    if (e.code === 'ENOENT') return [];
    throw e;
  })).sort((a, b) => (a.name < b.name ? -1 : 1));
  for (const entry of names) {
    const path = join(folder, entry.name);
    if (skip.has(path)) continue;
    if (entry.isDirectory()) yield* walk(root, skip, path);
    else if (entry.isFile()) yield path;
  }
}

async function* entries(settings: BackupSettings, count: { files: number }): AsyncGenerator<ArchiveEntry> {
  // The database first: a file uploaded meanwhile is only an extra, while the other way round a record could miss its file.
  yield { name: DATABASE_ENTRY, content: dumpDatabase(settings) };
  const root = resolve(settings.storageRoot);
  const skip = new Set([resolve(settings.dir), ...[...LEFT_OUT].map((n) => join(root, n))]);
  for await (const path of walk(root, skip)) {
    // The retention job may delete a file while the backup runs; its record in the dump says so or soon will.
    const handle = await open(path, 'r').catch((e: NodeJS.ErrnoException) => {
      if (e.code === 'ENOENT') return null;
      throw e;
    });
    if (!handle) continue;
    count.files += 1;
    yield { name: FILES + relative(root, path).split(sep).join('/'), content: handle.createReadStream() as AsyncIterable<Buffer> };
  }
}

export interface BackupSummary {
  file: string;
  bytes: number;
  files: number;
  deleted: number;
}

const stamp = (now: Date): string => now.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);

/** Writes, reads back and only then keeps a backup; older ones go only after the new one has proved good. */
export async function runBackup(settings: BackupSettings, now = new Date()): Promise<BackupSummary> {
  await mkdir(settings.dir, { recursive: true, mode: 0o700 });
  const file = join(settings.dir, `books-${stamp(now)}.bkp`);
  const partial = `${file}.partial`;
  const count = { files: 0 };
  try {
    await pipeline(Readable.from(encrypt(pack(entries(settings, count)), settings.key)), createWriteStream(partial, { flags: 'wx', mode: 0o600, flush: true }));
    const read = await checkBackup(partial, settings.key);
    if (read.files !== count.files || read.databaseBytes === 0) throw new Error('The new backup did not read back complete.');
    await rename(partial, file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') await rm(partial, { force: true });
    throw error;
  }
  return { file, bytes: (await stat(file)).size, files: count.files, deleted: await prune(settings.dir, settings.keep) };
}

/** Backups in the folder, newest first. */
export async function listBackups(dir: string): Promise<string[]> {
  return (await readdir(dir)).filter((n) => NAME.test(n)).sort().reverse();
}

/** Keeps the newest `keep` and touches nothing that is not a backup file of this app. */
async function prune(dir: string, keep: number): Promise<number> {
  const old = (await listBackups(dir)).slice(Math.max(1, keep));
  for (const name of old) await rm(join(dir, name));
  // A half-written file left by a crash, once it is a day old.
  for (const name of (await readdir(dir)).filter((n) => PARTIAL.test(n))) {
    const path = join(dir, name);
    if (Date.now() - (await stat(path)).mtimeMs > 24 * 3600_000) await rm(path);
  }
  return old.length;
}

/** Decrypts the whole file and counts what is in it. Throws `BackupFileError` on a wrong key or any damage. */
export async function checkBackup(file: string, key: string): Promise<{ files: number; databaseBytes: number }> {
  let files = 0;
  let databaseBytes = 0;
  for await (const entry of unpack(decrypt(createReadStream(file) as AsyncIterable<Buffer>, key))) {
    const bytes = await drain(entry.content);
    if (entry.name === DATABASE_ENTRY) databaseBytes = bytes;
    else files += 1;
  }
  return { files, databaseBytes };
}

/** The path a stored file goes back to; refuses a name that would leave the folder. */
export function safeTarget(root: string, name: string): string {
  const inside = name.slice(FILES.length);
  const target = resolve(root, inside);
  const rel = relative(resolve(root), target);
  if (!name.startsWith(FILES) || inside === '' || isAbsolute(inside) || inside.includes('\\') || rel === '' || rel.startsWith('..') || isAbsolute(rel)) throw new Error('The backup holds a file name that is not allowed.');
  return target;
}

async function isEmptyFolder(path: string): Promise<boolean> {
  const info = await lstat(path).catch(() => null);
  if (!info) return true;
  if (!info.isDirectory()) return false;
  const dir = await opendir(path);
  try {
    return (await dir.read()) === null;
  } finally {
    await dir.close();
  }
}

export interface RestoreTarget {
  databaseUrl: string;
  storageRoot: string;
  pgBin?: string | undefined;
}

/**
 * Puts a backup into an EMPTY database and an EMPTY folder. It never writes over live books: point the app at the restored
 * copy once it has been looked at. The database goes in as one transaction.
 */
export async function restoreBackup(file: string, key: string, target: RestoreTarget): Promise<{ files: number }> {
  await checkBackup(file, key);
  if (!(await isEmptyFolder(target.storageRoot))) throw new Error('The folder for the uploaded files is not empty. Choose a new one.');
  const client = new pg.Client({ connectionString: target.databaseUrl });
  await client.connect();
  try {
    const { rows } = await client.query<{ n: number }>("SELECT count(*)::int AS n FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace WHERE c.relkind IN ('r', 'p') AND s.nspname NOT IN ('pg_catalog', 'information_schema') AND s.nspname NOT LIKE 'pg_toast%'");
    if (rows[0]!.n > 0) throw new Error('The database already has tables. Restore into a new, empty database.');
  } finally {
    await client.end();
  }

  let files = 0;
  await mkdir(target.storageRoot, { recursive: true, mode: 0o700 });
  for await (const entry of unpack(decrypt(createReadStream(file) as AsyncIterable<Buffer>, key))) {
    if (entry.name === DATABASE_ENTRY) {
      const env = pgEnv(target.databaseUrl);
      const child = spawn(tool(target, 'pg_restore'), ['--no-owner', '--no-password', '--single-transaction', '--exit-on-error', '--dbname', env['PGDATABASE']!], { env, stdio: ['pipe', 'ignore', 'pipe'] });
      const exit = watch(child, 'pg_restore');
      // When pg_restore stops early the pipe breaks too; its own message is the useful one.
      const fed = pipeline(Readable.from(entry.content), child.stdin).catch((e: unknown) => e);
      await exit;
      const problem = await fed;
      if (problem) throw problem;
    } else {
      const path = safeTarget(target.storageRoot, entry.name);
      await mkdir(dirname(path), { recursive: true });
      const out = createWriteStream(path, { flags: 'wx', mode: 0o600 });
      await pipeline(Readable.from(entry.content), out);
      await finished(out).catch(() => undefined);
      files += 1;
    }
  }
  return { files };
}
