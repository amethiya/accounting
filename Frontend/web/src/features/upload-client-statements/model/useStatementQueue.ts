import type { PracticeStatementClient } from '@books/shared';
import { PRACTICE_STATEMENT_FILES_MAX } from '@books/shared';
import { useCallback, useEffect, useRef, useState } from 'react';

import { accountFor, guessTarget } from './guess.js';
import { ACCEPTED_EXTENSIONS, MAX_UPLOAD_BYTES, fileExtension, isPdfFile } from '../../../entities/statement-upload/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { uploadStatement } from '../../../shared/api/statement.js';

export type FileProblem = 'type' | 'size' | 'empty';

export interface QueuedStatement {
  key: string;
  file: File;
  /** Set when the file can never be sent. */
  problem: FileProblem | null;
  clientId: string | null;
  bankAccountId: string | null;
  /** The client came from the file name and nobody has changed it yet. */
  guessed: boolean;
  password: string;
  state: 'waiting' | 'sending' | 'sent' | 'failed';
  error: unknown;
}

/** The server allows about 100 requests a minute; when it says "too many", wait and try the same file again. */
const RATE_LIMIT_WAIT_MS = 20_000;
const RATE_LIMIT_TRIES = 6;

export function problemOf(file: File): FileProblem | null {
  if (!(ACCEPTED_EXTENSIONS as readonly string[]).includes(fileExtension(file.name))) return 'type';
  if (file.size === 0) return 'empty';
  return file.size > MAX_UPLOAD_BYTES ? 'size' : null;
}

export const isReady = (row: QueuedStatement): boolean =>
  row.problem === null && row.clientId !== null && row.bankAccountId !== null && (row.state === 'waiting' || row.state === 'failed');

const sameFile = (a: File, b: File) => a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;

/**
 * The files of one go and what became of each (T-2622). Files are sent one after the other, each into its own client's books
 * through the client's normal upload, so one bad file never stops the rest.
 */
export function useStatementQueue(clients: PracticeStatementClient[], onSent: () => void) {
  const [rows, setRows] = useState<QueuedStatement[]>([]);
  const [sending, setSending] = useState(false);
  /** The server asked for a pause. */
  const [paused, setPaused] = useState(false);
  /** How many of the last picked files did not fit under the limit. */
  const [leftOut, setLeftOut] = useState(0);
  const nextKey = useRef(0);
  const alive = useRef(true);
  const wake = useRef<(() => void) | null>(null);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      wake.current?.();
    };
  }, []);

  useEffect(() => {
    if (!sending) return undefined;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [sending]);

  const patch = useCallback((key: string, change: Partial<QueuedStatement>) => {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...change } : row)));
  }, []);

  function add(files: File[]) {
    const fresh = files.filter((file, i) => !rows.some((row) => sameFile(row.file, file)) && files.findIndex((other) => sameFile(other, file)) === i);
    const room = Math.max(0, PRACTICE_STATEMENT_FILES_MAX - rows.length);
    setLeftOut(Math.max(0, fresh.length - room));
    const added = fresh.slice(0, room).map((file): QueuedStatement => {
      const guess = guessTarget(file.name, clients);
      nextKey.current += 1;
      return { key: `f${nextKey.current}`, file, problem: problemOf(file), ...guess, guessed: guess.clientId !== null, password: '', state: 'waiting', error: null };
    });
    setRows([...rows, ...added]);
  }

  function setClient(row: QueuedStatement, clientId: string | null) {
    const client = clients.find((c) => c.id === clientId);
    patch(row.key, { clientId, bankAccountId: client ? accountFor(row.file.name, client) : null, guessed: false, state: 'waiting', error: null });
  }

  async function sendOne(row: QueuedStatement): Promise<void> {
    if (row.clientId === null || row.bankAccountId === null) return;
    for (let attempt = 1; ; attempt += 1) {
      try {
        await uploadStatement({
          companyId: row.clientId,
          bankAccountId: row.bankAccountId,
          file: row.file,
          password: isPdfFile(row.file) && row.password ? row.password : undefined,
        });
        return;
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 429 || attempt >= RATE_LIMIT_TRIES) throw error;
        setPaused(true);
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, error.retryAfterMs ?? RATE_LIMIT_WAIT_MS);
          wake.current = () => {
            clearTimeout(timer);
            resolve();
          };
        });
        wake.current = null;
        if (!alive.current) throw error;
        setPaused(false);
      }
    }
  }

  async function send() {
    if (sending) return;
    setSending(true);
    for (const row of rows.filter(isReady)) {
      // Leaving the page stops after the file being sent; what is already with the server goes on being read there.
      if (!alive.current) return;
      patch(row.key, { state: 'sending', error: null });
      try {
        await sendOne(row);
        // The password is used once and not kept.
        patch(row.key, { state: 'sent', password: '' });
        onSent();
      } catch (error) {
        patch(row.key, { state: 'failed', error });
      }
    }
    setPaused(false);
    setSending(false);
  }

  return {
    rows,
    sending,
    paused,
    leftOut,
    add,
    setClient,
    patch,
    send,
    remove: (key: string) => setRows((current) => current.filter((row) => row.key !== key)),
    clearSent: () => setRows((current) => current.filter((row) => row.state !== 'sent')),
  };
}
