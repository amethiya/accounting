
import {
  periodRange,
  type GstDriftDoc,
  type GstDriftFacts,
  type GstDriftView,
  type GstReturnType,
} from '@books/shared';
import { Decimal } from 'decimal.js';
import { createHash } from 'node:crypto';

import { getSummary as getGstr1Summary } from './gst.gstr1.service.js';
import { buildGstr3bWorking } from './gst.gstr3b.service.js';
import { claimedRowKeys } from './gst.itc-match.service.js';
import { listOutward } from './gst.source.js';
import type { GstCtx } from './gst.types.js';
import { AppError } from '../../common/errors.js';
import * as expensesGst from '../expenses/expenses.gst.service.js';
import * as gstAdvances from '../gst-advances/gst-advances.service.js';
import * as purchaseGst from '../purchase/purchase.gst.service.js';

/**
 * T-1908 D2/D5 (Q-GST-17 A) - what a prepared or filed return contained, and the comparison with the books today.
 * The snapshot is the working view plus one fingerprinted entry per document used. Nothing here writes; the service
 * stores it. Money is decimal strings throughout.
 */

export const SNAPSHOT_MAX_BYTES = 5 * 1024 * 1024;

export interface SnapshotDoc {
  type: GstDriftDoc['type'];
  id: string;
  number: string | null;
  date: string;
  /** SHA-256 of the date, counterparty GSTIN, place of supply and per-head totals (not the id). */
  fingerprint: string;
  facts: GstDriftFacts;
  /** Issued by an online shop: it has no page of its own. */
  viaShop?: boolean;
}

export interface Totals {
  taxable: string;
  igst: string;
  cgst: string;
  sgst: string;
  cess: string;
}

export interface SnapshotBody {
  returnType: GstReturnType;
  period: string;
  takenAt: string;
  /** The figures drift is measured against: GSTR-1 net outward tax; GSTR-3B Table 3.1(a) outward taxable supplies. */
  totals: Totals;
  documents: SnapshotDoc[];
  summary?: unknown;
  view?: unknown;
  itcRowKeys?: string[];
}

const HEADS = ['taxable', 'igst', 'cgst', 'sgst', 'cess'] as const;
const d2 = (d: Decimal): string => d.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);

function sum(lines: Totals[]): Totals {
  const acc = { taxable: new Decimal(0), igst: new Decimal(0), cgst: new Decimal(0), sgst: new Decimal(0), cess: new Decimal(0) };
  for (const l of lines) for (const h of HEADS) acc[h] = acc[h].plus(l[h]);
  return { taxable: d2(acc.taxable), igst: d2(acc.igst), cgst: d2(acc.cgst), sgst: d2(acc.sgst), cess: d2(acc.cess) };
}

export function fingerprintOf(f: GstDriftFacts): string {
  return createHash('sha256')
    .update([f.date, f.gstin ?? '', f.placeOfSupply, f.taxable, f.igst, f.cgst, f.sgst, f.cess].join('|'))
    .digest('hex');
}

function toDoc(type: SnapshotDoc['type'], id: string, number: string | null, facts: GstDriftFacts): SnapshotDoc {
  return { type, id, number, date: facts.date, fingerprint: fingerprintOf(facts), facts };
}

async function outwardDocs(ctx: GstCtx, range: { from: string; to: string }): Promise<SnapshotDoc[]> {
  const [docs, advances] = await Promise.all([listOutward(ctx, range), gstAdvances.listForReturn(ctx, range)]);
  // T-6704: an advance counts in the month the money came, and each use in the month of its invoice.
  const inRange = (r: { date: string }): boolean => r.date >= range.from && r.date <= range.to;
  const factsOf = (a: gstAdvances.AdvanceForReturn, r: { date: string } & Totals): GstDriftFacts => ({ date: r.date, gstin: null, placeOfSupply: a.placeOfSupply, taxable: r.taxable, igst: r.igst, cgst: r.cgst, sgst: r.sgst, cess: r.cess });
  const advanceDocs = advances.flatMap((a) => [
    ...(inRange(a) ? [toDoc('gst_advance', a.id, a.receiptNumber, factsOf(a, a))] : []),
    ...a.uses.filter(inRange).map((u) => toDoc('gst_advance_use', u.id, u.invoiceNumber, factsOf(a, u))),
  ]);
  const own = docs
    .filter((d) => d.status === 'posted')
    .map((d) => {
      const t = sum(d.lines.map((l) => ({ taxable: l.taxableAmount, igst: l.igst, cgst: l.cgst, sgst: l.sgst, cess: l.cess })));
      const doc = toDoc(d.docType, d.id, d.number, { date: d.date, gstin: d.customerGstin, placeOfSupply: d.placeOfSupply, ...t });
      return d.shop ? { ...doc, viaShop: true } : doc;
    });
  return [...own, ...advanceDocs];
}

async function inwardDocs(ctx: GstCtx, range: { from: string; to: string }): Promise<SnapshotDoc[]> {
  const c = { client: ctx.client, companyId: ctx.companyId };
  const [purchase, expenses] = await Promise.all([purchaseGst.listInwardDocuments(c, range), expensesGst.listInwardDocuments(c, range)]);
  return [...purchase, ...expenses].map((d) => {
    const t = sum(d.lines.map((l) => ({ taxable: l.taxable, igst: l.igst, cgst: l.cgst, sgst: l.sgst, cess: l.cess })));
    return toDoc(d.documentType, d.id, d.number, { date: d.date, gstin: d.supplierGstin, placeOfSupply: d.placeOfSupply, ...t });
  });
}

const byKey = (a: SnapshotDoc, b: SnapshotDoc): number => (a.type + a.id).localeCompare(b.type + b.id);

/** Builds the snapshot of the return as the books stand now. Throws the working's own errors (not registered, bad period). */
export async function buildSnapshot(ctx: GstCtx, returnType: GstReturnType, period: string): Promise<SnapshotBody> {
  const range = periodRange(period);
  const takenAt = new Date().toISOString();
  if (returnType === 'gstr1') {
    const [summary, documents] = await Promise.all([getGstr1Summary(ctx, period), outwardDocs(ctx, range)]);
    return { returnType, period, takenAt, totals: { ...summary.totals }, documents: documents.sort(byKey), summary };
  }
  const view = await buildGstr3bWorking(ctx, period);
  const [outward, inward] = await Promise.all([outwardDocs(ctx, range), inwardDocs(ctx, range)]);
  const itcRowKeys: string[] = [];
  for (const month of range.months) itcRowKeys.push(...(await claimedRowKeys(ctx, month)));
  const a = view.t31.a;
  return {
    returnType,
    period,
    takenAt,
    totals: { taxable: a.taxable, igst: a.igst, cgst: a.cgst, sgst: a.sgst, cess: a.cess },
    documents: [...outward, ...inward].sort(byKey),
    view,
    itcRowKeys: itcRowKeys.sort(),
  };
}

/** Hash of the content that matters (not the time it was taken, not the working's generated-at stamp). */
export function snapshotHash(s: SnapshotBody): string {
  return createHash('sha256')
    .update(JSON.stringify({ totals: s.totals, documents: s.documents.map((d) => [d.type, d.id, d.fingerprint]), itc: s.itcRowKeys ?? [] }))
    .digest('hex');
}

/** D2: a snapshot over 5 MB is refused (and `architect` told). */
export function assertSnapshotSize(s: SnapshotBody): void {
  if (Buffer.byteLength(JSON.stringify(s), 'utf8') > SNAPSHOT_MAX_BYTES) throw new AppError('GST_SNAPSHOT_TOO_LARGE');
}

const driftDoc = (d: SnapshotDoc): GstDriftDoc => ({
  type: d.type,
  id: d.id,
  number: d.number,
  date: d.date,
  taxable: d.facts.taxable,
  igst: d.facts.igst,
  cgst: d.facts.cgst,
  sgst: d.facts.sgst,
  cess: d.facts.cess,
  ...(d.viaShop ? { viaShop: true } : {}),
});

/** D5: the documents and totals that differ between what was stored and what the books say now. */
export function diffSnapshots(
  stored: Pick<SnapshotBody, 'returnType' | 'period' | 'takenAt' | 'totals' | 'documents'>,
  current: Pick<SnapshotBody, 'totals' | 'documents'>,
  status: GstDriftView['status'],
): GstDriftView {
  const before = new Map(stored.documents.map((d) => [d.type + d.id, d]));
  const after = new Map(current.documents.map((d) => [d.type + d.id, d]));
  const added: GstDriftDoc[] = [];
  const removed: GstDriftDoc[] = [];
  const changed: GstDriftView['changed'] = [];
  for (const [k, now] of after) {
    const was = before.get(k);
    if (!was) added.push(driftDoc(now));
    else if (was.fingerprint !== now.fingerprint) changed.push({ ...driftDoc(now), before: was.facts, after: now.facts });
  }
  for (const [k, was] of before) if (!after.has(k)) removed.push(driftDoc(was));
  const delta = (h: (typeof HEADS)[number]): string => d2(new Decimal(current.totals[h]).minus(stored.totals[h]));
  return {
    returnType: stored.returnType,
    period: stored.period,
    status,
    snapshotAt: stored.takenAt,
    added,
    removed,
    changed,
    totalsDelta: { taxable: delta('taxable'), igst: delta('igst'), cgst: delta('cgst'), sgst: delta('sgst'), cess: delta('cess') },
  };
}

export const driftCountOf = (v: Pick<GstDriftView, 'added' | 'removed' | 'changed'>): number => v.added.length + v.removed.length + v.changed.length;
