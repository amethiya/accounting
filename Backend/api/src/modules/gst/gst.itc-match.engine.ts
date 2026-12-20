import type { ItcDocumentType, ItcMatchStatus } from '@books/shared';
import { Decimal } from 'decimal.js';


/**
 * T-1906 D4/D5 - the pure, deterministic GSTR-2B to books match engine. No I/O, no clock. Decisions first (link,
 * ignore), then pass 1 (exact supplier GSTIN + normalised number) and pass 2 (probable), each one-to-one and greedy
 * by smallest total difference, ties broken by document date then id. Accept is applied last.
 */

const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
export const ZERO = new D(0);

export interface Amounts {
  taxable: Decimal;
  igst: Decimal;
  cgst: Decimal;
  sgst: Decimal;
  cess: Decimal;
}
export type Heads = Pick<Amounts, 'igst' | 'cgst' | 'sgst' | 'cess'>;

export const HEADS = ['taxable', 'igst', 'cgst', 'sgst', 'cess'] as const;

export interface PortalDoc {
  id: string;
  rowKey: string;
  docType: 'invoice' | 'credit_note' | 'debit_note';
  supplierGstin: string;
  docNumberKey: string;
  docDate: string;
  itcAvailable: boolean;
  amounts: Amounts;
}

export interface BooksDoc {
  documentType: ItcDocumentType;
  id: string;
  supplierGstin: string;
  /** Normalised supplier bill number; null when the document carries none. */
  numberKey: string | null;
  date: string;
  /** The date the supplier's own document carries (falls back to the booking date). */
  billDate: string;
  /** Totals excluding reverse-charge lines (D2). */
  amounts: Amounts;
}

export type DecisionInput =
  | { action: 'link'; documentType: ItcDocumentType; documentId: string }
  | { action: 'accept' }
  | { action: 'ignore' };

export interface EngineInput {
  portal: PortalDoc[];
  books: BooksDoc[];
  decisions: Map<string, DecisionInput>;
  /** Documents reserved by a link decision on a row of another upload; auto passes skip them. */
  reservedDocs: Set<string>;
  /** Tolerance per head, as of the 2B document date. */
  tolerance: (asOf: string) => Decimal;
  period: { from: string; to: string };
}

export interface EngineRow {
  rowKey: string | null;
  portal: PortalDoc | null;
  book: BooksDoc | null;
  status: ItcMatchStatus;
  differences: Amounts | null;
  dateDiffers: boolean;
  /** books_only only: why the document could not take part in matching. */
  reason: string | null;
}

export const docKey = (type: ItcDocumentType, id: string): string => `${type}:${id}`;

/** "PS0007" and "PS7" agree: zeros that directly follow a non-digit and precede a digit are dropped. */
const foldZeros = (key: string): string => key.replace(/(?<=\D)0+(?=\d)/g, '');

const MS_DAY = 86_400_000;
const dayNumber = (iso: string): number => Math.floor(Date.parse(`${iso}T00:00:00Z`) / MS_DAY);

export function diffAmounts(p: Amounts, b: Amounts): Amounts {
  return {
    taxable: p.taxable.minus(b.taxable),
    igst: p.igst.minus(b.igst),
    cgst: p.cgst.minus(b.cgst),
    sgst: p.sgst.minus(b.sgst),
    cess: p.cess.minus(b.cess),
  };
}

const totalAbs = (d: Amounts): Decimal => HEADS.reduce((s, h) => s.plus(d[h].abs()), ZERO);
const within = (d: Amounts, tol: Decimal): boolean => HEADS.every((h) => d[h].abs().lte(tol));

/** Which kinds of books document a 2B document type can pair with. */
function compatible(portalType: PortalDoc['docType'], bookType: ItcDocumentType): boolean {
  if (portalType === 'credit_note') return bookType === 'debit_note';
  return bookType === 'purchase_bill' || bookType === 'expense'; // invoice and 2B debit_note
}

/** A document without a supplier bill number cannot be matched, except a debit note (matched on amounts, pass 2). */
const matchable = (b: BooksDoc): boolean => b.documentType === 'debit_note' || b.numberKey !== null;

interface Pair {
  portal: PortalDoc;
  book: BooksDoc;
  diff: Amounts;
  total: Decimal;
}

function sortPairs(pairs: Pair[]): void {
  pairs.sort((a, b) => {
    const t = a.total.comparedTo(b.total);
    if (t !== 0) return t;
    if (a.book.date !== b.book.date) return a.book.date < b.book.date ? -1 : 1;
    if (a.book.id !== b.book.id) return a.book.id < b.book.id ? -1 : 1;
    return a.portal.rowKey < b.portal.rowKey ? -1 : a.portal.rowKey > b.portal.rowKey ? 1 : 0;
  });
}

export function runMatch(input: EngineInput): EngineRow[] {
  const out: EngineRow[] = [];
  const bookByRef = new Map<string, BooksDoc>(input.books.map((b) => [docKey(b.documentType, b.id), b]));
  const usedBooks = new Set<string>();
  const usedPortal = new Set<string>();
  const pairedResult = new Map<string, EngineRow>();

  const mkPair = (p: PortalDoc, b: BooksDoc, status: ItcMatchStatus): EngineRow => ({
    rowKey: p.rowKey,
    portal: p,
    book: b,
    status,
    differences: diffAmounts(p.amounts, b.amounts),
    dateDiffers: p.docDate !== b.billDate,
    reason: null,
  });

  // 1. Decisions: ignore and link.
  for (const p of input.portal) {
    const dec = input.decisions.get(p.rowKey);
    if (!dec) continue;
    if (dec.action === 'ignore') {
      usedPortal.add(p.rowKey);
      pairedResult.set(p.rowKey, { rowKey: p.rowKey, portal: p, book: null, status: 'ignored', differences: null, dateDiffers: false, reason: null });
    } else if (dec.action === 'link') {
      const ref = docKey(dec.documentType, dec.documentId);
      const b = bookByRef.get(ref);
      if (b && !usedBooks.has(ref) && b.supplierGstin === p.supplierGstin) {
        usedBooks.add(ref);
        usedPortal.add(p.rowKey);
        pairedResult.set(p.rowKey, mkPair(p, b, 'matched_manual'));
      }
    }
  }

  const free = (b: BooksDoc): boolean => !usedBooks.has(docKey(b.documentType, b.id)) && !input.reservedDocs.has(b.id);

  // 2. Pass 1: exact key (1a, the stored normalised number) then the same key with zeros after a letter folded (1b:
  //    "PS0007" and "PS7"). Credit notes are never matched this way (our debit note carries no supplier note number).
  const pass1 = (keyOf: (k: string) => string): void => {
    const byKey = new Map<string, BooksDoc[]>();
    for (const b of input.books) {
      if (b.numberKey === null) continue;
      const k = `${b.supplierGstin}|${keyOf(b.numberKey)}`;
      const list = byKey.get(k) ?? [];
      list.push(b);
      byKey.set(k, list);
    }
    const pairs: Pair[] = [];
    for (const p of input.portal) {
      if (usedPortal.has(p.rowKey) || p.docType === 'credit_note') continue;
      for (const b of byKey.get(`${p.supplierGstin}|${keyOf(p.docNumberKey)}`) ?? []) {
        if (!free(b) || !compatible(p.docType, b.documentType)) continue;
        const diff = diffAmounts(p.amounts, b.amounts);
        pairs.push({ portal: p, book: b, diff, total: totalAbs(diff) });
      }
    }
    sortPairs(pairs);
    for (const pr of pairs) {
      const ref = docKey(pr.book.documentType, pr.book.id);
      if (usedPortal.has(pr.portal.rowKey) || usedBooks.has(ref)) continue;
      usedPortal.add(pr.portal.rowKey);
      usedBooks.add(ref);
      pairedResult.set(pr.portal.rowKey, mkPair(pr.portal, pr.book, within(pr.diff, input.tolerance(pr.portal.docDate)) ? 'matched' : 'mismatch'));
    }
  };
  pass1((k) => k);
  pass1(foldZeros);

  // 3. Pass 2: probable - same GSTIN, all heads within tolerance, document dates within 31 days.
  const byGstin = new Map<string, BooksDoc[]>();
  for (const b of input.books) {
    if (!matchable(b)) continue;
    const list = byGstin.get(b.supplierGstin) ?? [];
    list.push(b);
    byGstin.set(b.supplierGstin, list);
  }
  const pass2: Pair[] = [];
  for (const p of input.portal) {
    if (usedPortal.has(p.rowKey)) continue;
    const tol = input.tolerance(p.docDate);
    for (const b of byGstin.get(p.supplierGstin) ?? []) {
      if (!free(b) || !compatible(p.docType, b.documentType)) continue;
      if (Math.abs(dayNumber(p.docDate) - dayNumber(b.billDate)) > 31) continue;
      const diff = diffAmounts(p.amounts, b.amounts);
      if (!within(diff, tol)) continue;
      pass2.push({ portal: p, book: b, diff, total: totalAbs(diff) });
    }
  }
  sortPairs(pass2);
  for (const pr of pass2) {
    const ref = docKey(pr.book.documentType, pr.book.id);
    if (usedPortal.has(pr.portal.rowKey) || usedBooks.has(ref)) continue;
    usedPortal.add(pr.portal.rowKey);
    usedBooks.add(ref);
    pairedResult.set(pr.portal.rowKey, mkPair(pr.portal, pr.book, 'probable'));
  }

  // 4. Accept turns a probable or mismatch pair into a manual match.
  for (const [rowKey, row] of pairedResult) {
    if (input.decisions.get(rowKey)?.action === 'accept' && (row.status === 'probable' || row.status === 'mismatch')) {
      row.status = 'matched_manual';
    }
  }

  // 5. Results, in 2B order, then the leftovers.
  for (const p of input.portal) {
    out.push(
      pairedResult.get(p.rowKey) ?? { rowKey: p.rowKey, portal: p, book: null, status: 'portal_only', differences: null, dateDiffers: false, reason: null },
    );
  }
  for (const b of input.books) {
    if (usedBooks.has(docKey(b.documentType, b.id))) continue;
    if (b.date < input.period.from || b.date > input.period.to) continue;
    out.push({
      rowKey: null,
      portal: null,
      book: b,
      status: 'books_only',
      differences: null,
      dateDiffers: false,
      reason: matchable(b) ? null : 'no_supplier_bill_number',
    });
  }
  return out;
}

/** Engine status of one portal row ignoring its own decision (used to validate `accept` and `ignore`). */
export function statusWithout(input: EngineInput, rowKey: string): ItcMatchStatus | null {
  const decisions = new Map(input.decisions);
  decisions.delete(rowKey);
  return runMatch({ ...input, decisions }).find((r) => r.rowKey === rowKey)?.status ?? null;
}
