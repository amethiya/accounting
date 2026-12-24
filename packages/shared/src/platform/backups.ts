import { z } from 'zod';

/** T-6001: the admin portal's view of the server's nightly encrypted backups (T-2105). No keys, paths or raw errors. */
export const backupName = z.string().regex(/^books-\d{8}-\d{6}\.bkp$/);
export const backupNameParams = z.object({ name: backupName });

/** Why a backup or a check failed, in the few ways someone can act on. `other` = read the server's log. */
export const backupProblem = z.enum(['tools_missing', 'no_right', 'no_space', 'folder', 'unreadable', 'other']);
export type BackupProblem = z.infer<typeof backupProblem>;

export const backupCheck = z.object({ at: z.string(), problem: backupProblem.nullable() });
export type BackupCheck = z.infer<typeof backupCheck>;

export const backupFile = z.object({
  name: backupName,
  madeAt: z.string(),
  bytes: z.number().int().nonnegative(),
  /** `waiting` until the check asked for has run. */
  checking: z.boolean(),
  lastCheck: backupCheck.nullable(),
});
export type BackupFile = z.infer<typeof backupFile>;

export const backupRun = z.object({
  startedAt: z.string(),
  /** Null while it is running. */
  finishedAt: z.string().nullable(),
  startedBy: z.enum(['schedule', 'person']),
  problem: backupProblem.nullable(),
});
export type BackupRun = z.infer<typeof backupRun>;

export const backupOverview = z.object({
  /** False until the server has a backup folder and a key; everything else is then empty. */
  on: z.boolean(),
  keep: z.number().int().positive(),
  nextRunAt: z.string().nullable(),
  /** A backup is running or waiting to start. */
  running: z.boolean(),
  lastRun: backupRun.nullable(),
  /** The folder could not be read. */
  folderProblem: z.boolean(),
  /** Newest first. */
  backups: z.array(backupFile),
});
export type BackupOverview = z.infer<typeof backupOverview>;
