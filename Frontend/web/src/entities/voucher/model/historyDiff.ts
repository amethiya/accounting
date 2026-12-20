import type { VoucherVersionView } from '@books/shared';

import { compareMoney } from '../../../shared/lib/money.js';

type Snapshot = VoucherVersionView['snapshot'];
type SnapshotLine = Snapshot['lines'][number];

export type HeaderField = 'date' | 'narration' | 'reference' | 'referenceDate';

export interface HeaderChange {
  field: HeaderField;
  before: string | null;
  after: string | null;
}

export type LineChange =
  | { kind: 'unchanged'; line: SnapshotLine }
  | { kind: 'added'; line: SnapshotLine }
  | { kind: 'removed'; line: SnapshotLine }
  | { kind: 'changed'; before: SnapshotLine; after: SnapshotLine; fields: Array<'debit' | 'credit' | 'narration'> };

export interface SnapshotDiff {
  header: HeaderChange[];
  lines: LineChange[];
  /** True when nothing differs (e.g. the first version has no predecessor, or a void keeps the same entry). */
  empty: boolean;
}

const HEADER_FIELDS: HeaderField[] = ['date', 'narration', 'reference', 'referenceDate'];

function sameAmount(a: string, b: string): boolean {
  return compareMoney(a, b) === 0;
}

function sameLine(a: SnapshotLine, b: SnapshotLine): boolean {
  return a.ledgerId === b.ledgerId && sameAmount(a.debit, b.debit) && sameAmount(a.credit, b.credit) && (a.narration ?? '') === (b.narration ?? '');
}

/**
 * What changed between two consecutive snapshots, computed in the browser (T-0805 D8). Lines have
 * no stable id in the log, so they are matched in two passes: identical lines first, then the
 * remaining lines on the same ledger (a changed amount or narration). What is left over was
 * removed from `previous` or added in `next`. `previous === null` means "first version": every
 * line is added.
 */
export function diffSnapshots(previous: Snapshot | null, next: Snapshot): SnapshotDiff {
  const header: HeaderChange[] = [];
  if (previous) {
    for (const field of HEADER_FIELDS) {
      const before = previous[field] ?? null;
      const after = next[field] ?? null;
      if ((before ?? '') !== (after ?? '')) header.push({ field, before, after });
    }
  }

  const prevLines = previous ? [...previous.lines] : [];
  const prevMatched = new Array<boolean>(prevLines.length).fill(false);
  const nextState = next.lines.map(() => ({ matched: false, prevIndex: -1, exact: false }));

  next.lines.forEach((line, i) => {
    const j = prevLines.findIndex((p, k) => !prevMatched[k] && sameLine(p, line));
    if (j >= 0) {
      prevMatched[j] = true;
      nextState[i] = { matched: true, prevIndex: j, exact: true };
    }
  });
  next.lines.forEach((line, i) => {
    if (nextState[i]?.matched) return;
    const j = prevLines.findIndex((p, k) => !prevMatched[k] && p.ledgerId === line.ledgerId);
    if (j >= 0) {
      prevMatched[j] = true;
      nextState[i] = { matched: true, prevIndex: j, exact: false };
    }
  });

  const lines: LineChange[] = [];
  next.lines.forEach((line, i) => {
    const state = nextState[i];
    if (!state?.matched) {
      lines.push({ kind: 'added', line });
      return;
    }
    const before = prevLines[state.prevIndex] as SnapshotLine;
    if (state.exact) {
      lines.push({ kind: 'unchanged', line });
      return;
    }
    const fields: Array<'debit' | 'credit' | 'narration'> = [];
    if (!sameAmount(before.debit, line.debit)) fields.push('debit');
    if (!sameAmount(before.credit, line.credit)) fields.push('credit');
    if ((before.narration ?? '') !== (line.narration ?? '')) fields.push('narration');
    lines.push({ kind: 'changed', before, after: line, fields });
  });
  prevLines.forEach((line, k) => {
    if (!prevMatched[k]) lines.push({ kind: 'removed', line });
  });

  const empty = header.length === 0 && lines.every((l) => l.kind === 'unchanged');
  return { header, lines, empty };
}
