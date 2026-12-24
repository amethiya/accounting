import { Decimal } from 'decimal.js';
import { createHash } from 'node:crypto';

/**
 * T-1607 D4: the auto-match, pure and deterministic (no I/O, no clock). Q-BNK-18 A.
 *
 * Over the unreconciled book entries and statement lines (the caller has already cut them at `asOf`):
 *   pass 1, reference:     same signed amount, a book token appears as a whole token in the line's reference or narration,
 *                          line date within [book date - 3, book date + 45] days;
 *   pass 2, amount + date: same signed amount, dates within 7 days of each other.
 * In each pass a pair is proposed only when each side has exactly one candidate among what is left; otherwise both
 * are counted as ambiguous and left for the user. Pass 1 runs before pass 2. Money is decimal.js.
 */

export interface MatchBook {
  voucherId: string;
  date: string;
  /** Signed, money in positive. */
  amount: string;
  /** Raw reference candidates: cheque number, instrument reference, voucher reference. */
  references: ReadonlyArray<string | null>;
}

export interface MatchLine {
  txnId: string;
  date: string;
  amount: string;
  reference: string | null;
  narration: string | null;
}

export type MatchRule = 'reference' | 'amount_date';

export interface MatchProposal {
  voucherId: string;
  txnId: string;
  rule: MatchRule;
  dayGap: number;
}

export interface MatchResult {
  proposals: MatchProposal[];
  ambiguousCount: number;
  token: string;
}

/** Upper-case alphanumerics only. */
const normalise = (s: string): string => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
const MIN_TOKEN = 4;
const DAY_MS = 86_400_000;

function dayNumber(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
}

/** Whole tokens of a line's reference and narration (split on anything that is not a letter or digit), plus the whole normalised reference. */
function lineTokens(line: MatchLine): Set<string> {
  const out = new Set<string>();
  for (const text of [line.reference, line.narration]) {
    if (!text) continue;
    for (const t of text.toUpperCase().split(/[^A-Z0-9]+/)) if (t.length > 0) out.add(t);
  }
  if (line.reference) out.add(normalise(line.reference));
  return out;
}

function bookTokens(book: MatchBook): string[] {
  const out = new Set<string>();
  for (const r of book.references) {
    if (!r) continue;
    const n = normalise(r);
    if (n.length >= MIN_TOKEN) out.add(n);
  }
  return [...out];
}

interface Prepared {
  book: MatchBook;
  tokens: string[];
  day: number;
  amount: Decimal;
}
interface PreparedLine {
  line: MatchLine;
  tokens: Set<string>;
  day: number;
  amount: Decimal;
}

type Test = (b: Prepared, l: PreparedLine) => boolean;

const referenceTest: Test = (b, l) => {
  if (!b.amount.eq(l.amount)) return false;
  const gap = l.day - b.day;
  if (gap < -3 || gap > 45) return false;
  return b.tokens.some((t) => l.tokens.has(t));
};

const amountDateTest: Test = (b, l) => b.amount.eq(l.amount) && Math.abs(l.day - b.day) <= 7;

export function autoMatch(books: readonly MatchBook[], lines: readonly MatchLine[]): MatchResult {
  let leftBooks: Prepared[] = books.map((book) => ({ book, tokens: bookTokens(book), day: dayNumber(book.date), amount: new Decimal(book.amount) }));
  let leftLines: PreparedLine[] = lines.map((line) => ({ line, tokens: lineTokens(line), day: dayNumber(line.date), amount: new Decimal(line.amount) }));
  const proposals: MatchProposal[] = [];
  const ambiguous = new Set<string>();

  const pass = (rule: MatchRule, test: Test): void => {
    const candidatesOfBook = new Map<string, PreparedLine[]>();
    const candidatesOfLine = new Map<string, Prepared[]>();
    for (const b of leftBooks) {
      for (const l of leftLines) {
        if (!test(b, l)) continue;
        (candidatesOfBook.get(b.book.voucherId) ?? candidatesOfBook.set(b.book.voucherId, []).get(b.book.voucherId)!).push(l);
        (candidatesOfLine.get(l.line.txnId) ?? candidatesOfLine.set(l.line.txnId, []).get(l.line.txnId)!).push(b);
      }
    }
    const usedBooks = new Set<string>();
    const usedLines = new Set<string>();
    for (const b of leftBooks) {
      const cands = candidatesOfBook.get(b.book.voucherId) ?? [];
      if (cands.length === 0) continue;
      const only = cands.length === 1 ? cands[0]! : null;
      if (only && (candidatesOfLine.get(only.line.txnId)?.length ?? 0) === 1) {
        proposals.push({ voucherId: b.book.voucherId, txnId: only.line.txnId, rule, dayGap: Math.abs(only.day - b.day) });
        usedBooks.add(b.book.voucherId);
        usedLines.add(only.line.txnId);
      } else {
        ambiguous.add(`b:${b.book.voucherId}`);
        for (const c of cands) ambiguous.add(`l:${c.line.txnId}`);
      }
    }
    leftBooks = leftBooks.filter((b) => !usedBooks.has(b.book.voucherId));
    leftLines = leftLines.filter((l) => !usedLines.has(l.line.txnId));
  };

  pass('reference', referenceTest);
  pass('amount_date', amountDateTest);

  // Whatever a later pass matched is no longer ambiguous.
  for (const p of proposals) {
    ambiguous.delete(`b:${p.voucherId}`);
    ambiguous.delete(`l:${p.txnId}`);
  }
  return { proposals, ambiguousCount: ambiguous.size, token: tokenOf(proposals) };
}

/** SHA-256 of the sorted pairs: what the user previewed is what a confirmation must still produce. */
export function tokenOf(proposals: readonly Pick<MatchProposal, 'voucherId' | 'txnId'>[]): string {
  const pairs = proposals.map((p) => `${p.voucherId}:${p.txnId}`).sort();
  return createHash('sha256').update(pairs.join('\n')).digest('hex');
}
