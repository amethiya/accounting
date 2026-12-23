import { REVIEW_BULK_MAX_ITEMS } from '@books/shared';
import type { BulkApproveItemResult, QueueItemView } from '@books/shared';
import { useCallback, useMemo, useRef, useState } from 'react';

import { ApiError } from '../../../shared/api/client.js';
import { bulkApproveReviewItems } from '../../../shared/api/review.js';
import { newIdempotencyKey } from '../../../shared/lib/idempotency.js';
import { sumMoney } from '../../../shared/lib/money.js';

/**
 * Bulk approve across clients (T-1102 D8). The server takes one company per request, at most
 * 100 items, so the selection is split per company and into chunks, and the chunks go one after
 * another. Every chunk keeps its own `Idempotency-Key` until it has an answer, so retrying a chunk
 * whose response was lost replays the stored result instead of posting twice (HANDOFF section 6.5).
 */

/** `unsent`: no definitive answer (network failure or 5xx), so a retry is safe with the same key. `rejected`: the server refused the whole chunk. */
export type ChunkStatus = 'pending' | 'running' | 'done' | 'unsent' | 'rejected';

export interface BulkChunk {
  key: string;
  companyId: string;
  rows: QueueItemView[];
  status: ChunkStatus;
  results?: BulkApproveItemResult[] | undefined;
  /** For a rejected chunk: the error to show against each of its documents. */
  error?: unknown;
}

export type DocumentOutcome =
  | { kind: 'approved'; number: string | null; awaitingNext: boolean }
  | { kind: 'failed'; reason: string; params?: Record<string, string | number> | undefined }
  | { kind: 'skipped'; reason: string; params?: Record<string, string | number> | undefined }
  | { kind: 'rejected'; error: unknown }
  | { kind: 'notSent' }
  | { kind: 'waiting' };

export interface DocumentResult {
  row: QueueItemView;
  outcome: DocumentOutcome;
}

export function planChunks(rows: readonly QueueItemView[]): BulkChunk[] {
  const byCompany = new Map<string, QueueItemView[]>();
  for (const row of rows) {
    const list = byCompany.get(row.company.id) ?? [];
    list.push(row);
    byCompany.set(row.company.id, list);
  }
  const chunks: BulkChunk[] = [];
  for (const [companyId, list] of byCompany) {
    for (let i = 0; i < list.length; i += REVIEW_BULK_MAX_ITEMS) {
      chunks.push({ key: newIdempotencyKey(), companyId, rows: list.slice(i, i + REVIEW_BULK_MAX_ITEMS), status: 'pending' });
    }
  }
  return chunks;
}

/** Counts, clients and the exact total of a selection, for the confirmation. Money is summed as decimal strings. */
export function summariseSelection(rows: readonly QueueItemView[]) {
  const perClient = new Map<string, { id: string; name: string; count: number }>();
  for (const row of rows) {
    const entry = perClient.get(row.company.id) ?? { id: row.company.id, name: row.company.name, count: 0 };
    entry.count += 1;
    perClient.set(row.company.id, entry);
  }
  return { count: rows.length, totalAmount: sumMoney(rows.map((r) => r.amount)), clients: [...perClient.values()] };
}

/** True when the failure left the outcome unknown, so the same request may be sent again. */
function isIndeterminate(error: unknown): boolean {
  return !(error instanceof ApiError) || error.status === 0 || error.status >= 500;
}

export function useBulkApprove(onApproved: (ids: string[]) => void) {
  const [chunks, setChunks] = useState<BulkChunk[]>([]);
  const [running, setRunning] = useState(false);
  const chunksRef = useRef<BulkChunk[]>([]);
  const runningRef = useRef(false);

  const commit = useCallback((next: BulkChunk[]) => {
    chunksRef.current = next;
    setChunks(next);
  }, []);

  const patch = useCallback(
    (index: number, change: Partial<BulkChunk>) => {
      commit(chunksRef.current.map((c, i) => (i === index ? { ...c, ...change } : c)));
    },
    [commit],
  );

  /** Sends every chunk that has no answer yet, in order. Stops at the first one with an unknown outcome. */
  const run = useCallback(async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    setRunning(true);
    try {
      for (let i = 0; i < chunksRef.current.length; i += 1) {
        const chunk = chunksRef.current[i];
        if (!chunk || chunk.status === 'done' || chunk.status === 'rejected') continue;
        patch(i, { status: 'running', error: undefined });
        try {
          const result = await bulkApproveReviewItems(
            {
              items: chunk.rows.map((r) => ({ id: r.id, expectedVersion: r.version })),
              confirmed: true,
              expected: { count: chunk.rows.length, totalAmount: sumMoney(chunk.rows.map((r) => r.amount)) },
            },
            chunk.companyId,
            chunk.key,
          );
          patch(i, { status: 'done', results: result.results });
          const approved = result.results.filter((r) => r.outcome === 'approved').map((r) => r.id);
          if (approved.length > 0) onApproved(approved);
        } catch (error) {
          if (isIndeterminate(error)) {
            patch(i, { status: 'unsent', error });
            return;
          }
          patch(i, { status: 'rejected', error });
        }
      }
    } finally {
      runningRef.current = false;
      setRunning(false);
    }
  }, [patch, onApproved]);

  const start = useCallback(
    (rows: readonly QueueItemView[]) => {
      commit(planChunks(rows));
      void run();
    },
    [commit, run],
  );

  const reset = useCallback(() => commit([]), [commit]);

  const documents = useMemo<DocumentResult[]>(
    () =>
      chunks.flatMap((chunk) =>
        chunk.rows.map((row): DocumentResult => {
          if (chunk.status === 'pending' || chunk.status === 'running') return { row, outcome: { kind: 'waiting' } };
          if (chunk.status === 'unsent') return { row, outcome: { kind: 'notSent' } };
          if (chunk.status === 'rejected') return { row, outcome: { kind: 'rejected', error: chunk.error } };
          const result = chunk.results?.find((r) => r.id === row.id);
          if (!result) return { row, outcome: { kind: 'failed', reason: 'REVIEW_ITEM_NOT_FOUND' } };
          if (result.outcome === 'approved') return { row, outcome: { kind: 'approved', number: result.voucher?.number ?? null, awaitingNext: result.awaitingNextLevel === true } };
          return { row, outcome: { kind: result.outcome, reason: result.reason ?? '', params: result.params } };
        }),
      ),
    [chunks],
  );

  return {
    chunks,
    documents,
    running,
    start,
    /** Sends the chunks that never got an answer again, with their original keys. */
    retry: run,
    reset,
    hasUnsent: chunks.some((c) => c.status === 'unsent'),
    doneCount: chunks.filter((c) => c.status === 'done' || c.status === 'rejected').length,
  };
}
