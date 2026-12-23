import {
  ITC_MATCH_STATUSES,
  periodRange,
  type GstItcBasis,
  type ItcCandidate,
  type ItcCandidateQuery,
  type ItcDecisionView,
  type ItcHeads,
  type ItcMatchFlag,
  type ItcMatchListResponse,
  type ItcMatchQuery,
  type ItcMatchRow,
  type ItcMatchStatus,
  type ItcMatchSummaryView,
  type SetItcDecisionBody,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import { gst2bNotUploaded, gstItcDecisionInvalid, gstItcDocumentNotFound, gstItcDocumentTaken, gstItcRowNotFound } from './gst.errors.js';
import { loadInwardBooks, toBooksView, type InwardBooks } from './gst.inward-source.js';
import {
  docKey,
  runMatch,
  ZERO,
  type Amounts,
  type BooksDoc,
  type DecisionInput,
  type EngineRow,
  type Heads,
  type PortalDoc,
} from './gst.itc-match.engine.js';
import * as repo from './gst.itc-match.repository.js';
import * as rulesRepo from './gst.rules.repository.js';
import { assertGstRegistered, assertValidPeriod, readSettings } from './gst.settings.service.js';
import { ruleResolver } from './gst.source.js';
import type { GstCtx } from './gst.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { recordOn } from '../audit/audit.service.js';
import * as mastersService from '../masters/masters.service.js';
import * as purchaseImport from '../purchase/purchase.import.service.js';

/**
 * T-1906: GSTR-2B to books ITC match. Read paths build one `Evaluation` (books window, the month's active upload,
 * decisions, the engine run); writes (link/accept/ignore, clear) are validated against it and then re-evaluated.
 * Never writes to purchase or expenses. Money is decimal.js throughout.
 */

const zeroHeads = (): Heads => ({ igst: ZERO, cgst: ZERO, sgst: ZERO, cess: ZERO });
const addHeads = (a: Heads, b: Heads, sign: 1 | -1 = 1): Heads => ({
  igst: a.igst.plus(sign === 1 ? b.igst : b.igst.negated()),
  cgst: a.cgst.plus(sign === 1 ? b.cgst : b.cgst.negated()),
  sgst: a.sgst.plus(sign === 1 ? b.sgst : b.sgst.negated()),
  cess: a.cess.plus(sign === 1 ? b.cess : b.cess.negated()),
});
const headsOf = (a: Amounts): Heads => ({ igst: a.igst, cgst: a.cgst, sgst: a.sgst, cess: a.cess });
const lowerHeads = (a: Heads, b: Heads): Heads => ({
  igst: Decimal.min(a.igst, b.igst),
  cgst: Decimal.min(a.cgst, b.cgst),
  sgst: Decimal.min(a.sgst, b.sgst),
  cess: Decimal.min(a.cess, b.cess),
});
const fmtHeads = (h: Heads): ItcHeads => ({ igst: h.igst.toFixed(2), cgst: h.cgst.toFixed(2), sgst: h.sgst.toFixed(2), cess: h.cess.toFixed(2) });

const portalSign = (t: PortalDoc['docType']): 1 | -1 => (t === 'credit_note' ? -1 : 1);

export interface EvalRow {
  engine: EngineRow;
  flags: ItcMatchFlag[];
  pastDeadline: boolean;
  booksInfo: InwardBooks | null;
}

export interface Evaluation {
  period: string;
  range: { from: string; to: string };
  basis: GstItcBasis;
  upload: repo.ActiveUpload | null;
  portalRows: Map<string, repo.PortalRowRecord>;
  rows: EvalRow[];
  decisions: Map<string, repo.DecisionRecord>;
  /** Every books document of the window, matched or not. */
  windowBooks: Map<string, InwardBooks>;
  /** Window documents not taken by an earlier month nor paired in this one. */
  freeBooks: InwardBooks[];
  /** Window documents dated in the period (books basis). */
  periodBooks: InwardBooks[];
  deadlinePassed: (doc: BooksDoc) => boolean;
}

function engineDecisions(all: Iterable<repo.DecisionRecord>, skip?: string): Map<string, DecisionInput> {
  const out = new Map<string, DecisionInput>();
  for (const d of all) {
    if (d.rowKey === skip) continue;
    if (d.action === 'link' && d.documentType && d.documentId) out.set(d.rowKey, { action: 'link', documentType: d.documentType, documentId: d.documentId });
    else if (d.action === 'accept') out.set(d.rowKey, { action: 'accept' });
    else if (d.action === 'ignore') out.set(d.rowKey, { action: 'ignore' });
  }
  return out;
}

function toPortalDoc(r: repo.PortalRowRecord): PortalDoc {
  return {
    id: r.id,
    rowKey: r.rowKey,
    docType: r.docType,
    supplierGstin: r.supplierGstin.toUpperCase(),
    docNumberKey: r.docNumberKey,
    docDate: r.docDate,
    itcAvailable: r.itcAvailable,
    amounts: { taxable: new Decimal(r.taxable), igst: new Decimal(r.igst), cgst: new Decimal(r.cgst), sgst: new Decimal(r.sgst), cess: new Decimal(r.cess) },
  };
}

const previousMonth = (period: string): string => {
  const y = Number(period.slice(0, 4));
  const m = Number(period.slice(5));
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
};

export async function evaluate(ctx: GstCtx, period: string, opts: { skipDecision?: string } = {}): Promise<Evaluation> {
  assertValidPeriod(period);
  await assertGstRegistered(ctx);
  const range = periodRange(period);
  const windowFrom = `${range.fyStartYear - 1}-04-01`; // D3: start of the previous financial year
  const [settings, allRules, decisionList, books, upload] = await Promise.all([
    readSettings(ctx),
    rulesRepo.listAllRules(ctx.client),
    repo.listDecisions(ctx.client, ctx.companyId),
    loadInwardBooks(ctx, { from: windowFrom, to: range.to }),
    repo.findActiveUpload(ctx.client, ctx.companyId, period),
  ]);
  const rule = ruleResolver(allRules);
  const tolerance = (asOf: string): Decimal => new Decimal(rule('itc_match_tolerance', asOf));
  const deadlinePassed = (doc: BooksDoc): boolean => {
    const fyStart = Number(doc.date.slice(5, 7)) >= 4 ? Number(doc.date.slice(0, 4)) : Number(doc.date.slice(0, 4)) - 1;
    const deadline = `${fyStart + 1}-${rule('itc_deadline', doc.date)}`; // D9: the MM-DD after the FY ends
    return deadline < range.to;
  };

  const live = decisionList.filter((d) => d.live);
  const reservedDocs = new Set(live.filter((d) => d.action === 'link' && d.documentId).map((d) => d.documentId as string));
  const decisions = engineDecisions(live, opts.skipDecision);
  const decisionByKey = new Map(live.map((d) => [d.rowKey, d]));

  // D3: documents already matched to an earlier month's active upload belong to that month.
  const taken = new Set<string>();
  const earlier = (await repo.listActiveUploads(ctx.client, ctx.companyId, windowFrom.slice(0, 7), previousMonth(period))).filter((u) => u.period !== period);
  for (const u of earlier) {
    const uRange = periodRange(u.period);
    const rows = await repo.listUploadRows(ctx.client, ctx.companyId, u.id);
    const result = runMatch({
      portal: rows.map(toPortalDoc),
      books: books.map((b) => b.doc).filter((d) => !taken.has(d.id)),
      decisions,
      reservedDocs,
      tolerance,
      period: { from: uRange.from, to: uRange.to },
    });
    for (const r of result) if (r.portal && r.book && r.status !== 'ignored') taken.add(r.book.id);
  }

  const portalList = upload ? await repo.listUploadRows(ctx.client, ctx.companyId, upload.id) : [];
  const portalRows = new Map(portalList.map((r) => [r.rowKey, r]));
  const windowBooks = new Map(books.map((b) => [docKey(b.doc.documentType, b.doc.id), b]));
  const candidates = books.filter((b) => !taken.has(b.doc.id));
  const result = runMatch({
    portal: portalList.map(toPortalDoc),
    books: candidates.map((b) => b.doc),
    decisions,
    reservedDocs,
    tolerance,
    period: { from: range.from, to: range.to },
  });

  const used = new Set<string>();
  const rows: EvalRow[] = result.map((engine) => {
    const booksInfo = engine.book ? (windowBooks.get(docKey(engine.book.documentType, engine.book.id)) ?? null) : null;
    if (engine.book) used.add(docKey(engine.book.documentType, engine.book.id));
    const pastDeadline = engine.book ? deadlinePassed(engine.book) : false;
    const flags: ItcMatchFlag[] = [];
    if (engine.dateDiffers) flags.push('date_differs');
    if (engine.portal && engine.book && !engine.portal.itcAvailable) flags.push('itc_not_available');
    if (pastDeadline) flags.push('past_itc_deadline');
    return { engine, flags, pastDeadline, booksInfo };
  });
  return {
    period,
    range,
    basis: settings.itcBasis,
    upload,
    portalRows,
    rows,
    decisions: decisionByKey,
    windowBooks,
    freeBooks: candidates.filter((b) => !used.has(docKey(b.doc.documentType, b.doc.id))),
    periodBooks: books.filter((b) => b.doc.date >= range.from && b.doc.date <= range.to),
    deadlinePassed,
  };
}

// ------------------------------------------------------------------ ITC for a period (D7)

export interface ItcForPeriod {
  period: string;
  basis: GstItcBasis;
  /** True when the setting says `matched_2b` but no 2B is uploaded, so the books figure is used. */
  fallback: boolean;
  fallbackReason: 'no_2b_uploaded' | null;
  claimable: ItcHeads;
  deferred: ItcHeads;
  portalOnly: ItcHeads;
  deferredDocuments: Array<{ documentType: string; id: string; number: string | null }>;
  /** T-1907 (additive): tax on the ineligible and reversal lines of the documents whose credit is claimed (signed: debit notes negative). Goes to 4A(5) and back out at 4B(1). */
  blockedAndReversal: ItcHeads;
  /** T-1907 (additive): eligible credit of documents past the ITC deadline (not claimed), and how many documents. */
  pastDeadline: ItcHeads;
  pastDeadlineCount: number;
}

interface ItcDecimal {
  basis: GstItcBasis;
  fallback: boolean;
  claimable: Heads;
  deferred: Heads;
  portalOnly: Heads;
  deferredDocuments: ItcForPeriod['deferredDocuments'];
  blockedAndReversal: Heads;
  pastDeadline: Heads;
  pastDeadlineCount: number;
}

/** Tax on the non-reverse-charge lines of a document that are ineligible or a reversal (they went to cost, Q-PUR-02 A). */
function blockedTax(b: InwardBooks): Heads {
  let h = zeroHeads();
  for (const l of b.info.lines) {
    if (l.reverseCharge || l.itcEligibility === 'eligible') continue;
    h = addHeads(h, { igst: new Decimal(l.igst), cgst: new Decimal(l.cgst), sgst: new Decimal(l.sgst), cess: new Decimal(l.cess) });
  }
  return h;
}

/** The single place the ITC basis (Q-GST-14) is applied: change here to move to another basis. */
function computeItc(ev: Evaluation): ItcDecimal {
  const useBooks = ev.basis === 'books' || ev.upload === null;
  let claimable = zeroHeads();
  let deferred = zeroHeads();
  let portalOnly = zeroHeads();
  let blockedAndReversal = zeroHeads();
  let pastDeadline = zeroHeads();
  let pastDeadlineCount = 0;
  const deferredDocuments: ItcForPeriod['deferredDocuments'] = [];
  const sign = (b: InwardBooks): 1 | -1 => (b.doc.documentType === 'debit_note' ? -1 : 1);

  for (const r of ev.rows) {
    if (r.engine.status === 'portal_only' && r.engine.portal?.itcAvailable) {
      portalOnly = addHeads(portalOnly, headsOf(r.engine.portal.amounts), portalSign(r.engine.portal.docType));
    }
  }
  if (useBooks) {
    for (const b of ev.periodBooks) {
      if (ev.deadlinePassed(b.doc)) {
        pastDeadline = addHeads(pastDeadline, b.eligible, sign(b));
        pastDeadlineCount += 1;
        continue;
      }
      claimable = addHeads(claimable, b.eligible, sign(b));
      blockedAndReversal = addHeads(blockedAndReversal, blockedTax(b), sign(b));
    }
  } else {
    for (const r of ev.rows) {
      const { engine, booksInfo } = r;
      if (!booksInfo) continue;
      if (r.pastDeadline) {
        pastDeadline = addHeads(pastDeadline, booksInfo.eligible, sign(booksInfo));
        pastDeadlineCount += 1;
        continue;
      }
      const claim = (engine.status === 'matched' || engine.status === 'matched_manual') && engine.portal?.itcAvailable;
      if (claim && engine.portal) {
        claimable = addHeads(claimable, lowerHeads(headsOf(engine.portal.amounts), booksInfo.eligible), sign(booksInfo));
        blockedAndReversal = addHeads(blockedAndReversal, blockedTax(booksInfo), sign(booksInfo));
      } else if (engine.status === 'books_only' || engine.status === 'mismatch' || engine.status === 'probable') {
        deferred = addHeads(deferred, booksInfo.eligible, sign(booksInfo));
        deferredDocuments.push({ documentType: booksInfo.info.documentType, id: booksInfo.info.id, number: booksInfo.info.number });
      }
    }
  }
  return { basis: ev.basis, fallback: ev.basis === 'matched_2b' && ev.upload === null, claimable, deferred, portalOnly, deferredDocuments, blockedAndReversal, pastDeadline, pastDeadlineCount };
}

/** Exported for T-1907 (GSTR-3B Table 4). Company-scoped through `ctx`; works with or without an uploaded 2B. */
export async function getItcForPeriod(ctx: GstCtx, period: string): Promise<ItcForPeriod> {
  const ev = await evaluate(ctx, period);
  const itc = computeItc(ev);
  return {
    period,
    basis: itc.basis,
    fallback: itc.fallback,
    fallbackReason: itc.fallback ? 'no_2b_uploaded' : null,
    claimable: fmtHeads(itc.claimable),
    deferred: fmtHeads(itc.deferred),
    portalOnly: fmtHeads(itc.portalOnly),
    deferredDocuments: itc.deferredDocuments,
    blockedAndReversal: fmtHeads(itc.blockedAndReversal),
    pastDeadline: fmtHeads(itc.pastDeadline),
    pastDeadlineCount: itc.pastDeadlineCount,
  };
}

/** T-1908 D2: the 2B row keys whose credit the period's claimable figure rests on (matched or manually matched, ITC available). */
export async function claimedRowKeys(ctx: GstCtx, period: string): Promise<string[]> {
  const ev = await evaluate(ctx, period);
  const keys: string[] = [];
  for (const r of ev.rows) {
    const { engine } = r;
    if ((engine.status === 'matched' || engine.status === 'matched_manual') && engine.portal?.itcAvailable && engine.rowKey) keys.push(engine.rowKey);
  }
  return keys.sort();
}

// ------------------------------------------------------------------ views

function decisionView(d: repo.DecisionRecord | undefined): ItcDecisionView | null {
  return d ? { action: d.action, reason: d.reason, note: d.note, decidedBy: { id: d.decidedBy, name: d.decidedByName }, decidedAt: d.decidedAt } : null;
}

function toRow(ev: Evaluation, r: EvalRow): ItcMatchRow {
  const { engine } = r;
  const portal = engine.rowKey ? ev.portalRows.get(engine.rowKey) : undefined;
  const d = engine.differences;
  return {
    key: engine.rowKey ?? `doc:${engine.book?.id ?? ''}`,
    status: engine.status,
    flags: r.flags,
    reason: engine.reason,
    portal: portal
      ? {
          id: portal.id,
          rowKey: portal.rowKey,
          section: portal.section,
          docType: portal.docType,
          supplierGstin: portal.supplierGstin,
          supplierName: portal.supplierName,
          docNumber: portal.docNumber,
          docDate: portal.docDate,
          originalDocNumber: portal.originalDocNumber,
          placeOfSupply: portal.placeOfSupply,
          reverseCharge: portal.reverseCharge,
          itcAvailable: portal.itcAvailable,
          itcUnavailableReason: portal.itcUnavailableReason,
          invoiceValue: portal.invoiceValue,
          taxable: portal.taxable,
          igst: portal.igst,
          cgst: portal.cgst,
          sgst: portal.sgst,
          cess: portal.cess,
          supplierPeriod: portal.supplierPeriod,
          supplierFilingDate: portal.supplierFilingDate,
        }
      : null,
    books: r.booksInfo ? toBooksView(r.booksInfo) : null,
    differences: d ? { taxable: d.taxable.toFixed(2), igst: d.igst.toFixed(2), cgst: d.cgst.toFixed(2), sgst: d.sgst.toFixed(2), cess: d.cess.toFixed(2) } : null,
    decision: engine.rowKey ? decisionView(ev.decisions.get(engine.rowKey)) : null,
  };
}

function buildSummary(ev: Evaluation): ItcMatchSummaryView {
  const counts = Object.fromEntries(ITC_MATCH_STATUSES.map((s) => [s, 0])) as Record<ItcMatchStatus, number>;
  let portal = zeroHeads();
  let booksMatched = zeroHeads();
  for (const r of ev.rows) {
    counts[r.engine.status] += 1;
    if (r.engine.portal) portal = addHeads(portal, headsOf(r.engine.portal.amounts), portalSign(r.engine.portal.docType));
    if ((r.engine.status === 'matched' || r.engine.status === 'matched_manual') && r.engine.book) {
      booksMatched = addHeads(booksMatched, headsOf(r.engine.book.amounts), r.engine.book.documentType === 'debit_note' ? -1 : 1);
    }
  }
  const itc = computeItc(ev);
  return {
    period: ev.period,
    upload: ev.upload ? { id: ev.upload.id, fileName: ev.upload.fileName, uploadedAt: ev.upload.uploadedAt } : null,
    counts,
    totals: {
      portal: fmtHeads(portal),
      booksMatched: fmtHeads(booksMatched),
      claimable: fmtHeads(itc.claimable),
      deferred: fmtHeads(itc.deferred),
      portalOnly: fmtHeads(itc.portalOnly),
    },
    basis: itc.basis,
    fallback: itc.fallback,
  };
}

export async function getSummary(ctx: GstCtx, period: string): Promise<ItcMatchSummaryView> {
  return buildSummary(await evaluate(ctx, period));
}

function matchesSearch(row: ItcMatchRow, needle: string): boolean {
  const fields = [
    row.portal?.supplierName,
    row.portal?.supplierGstin,
    row.portal?.docNumber,
    row.books?.supplierName,
    row.books?.supplierGstin,
    row.books?.number,
    row.books?.supplierBillNumber,
  ];
  return fields.some((f) => typeof f === 'string' && f.toLowerCase().includes(needle));
}

export async function list(ctx: GstCtx, q: ItcMatchQuery): Promise<ItcMatchListResponse> {
  const ev = await evaluate(ctx, q.period);
  const booksOnlyView = q.status?.length === 1 && q.status[0] === 'books_only';
  if (!ev.upload && !booksOnlyView) throw gst2bNotUploaded();
  const needle = q.search?.toLowerCase();
  const gstin = q.supplierGstin;
  const all = ev.rows
    .filter((r) => !q.status || q.status.includes(r.engine.status))
    .map((r) => toRow(ev, r))
    .filter((r) => !gstin || (r.portal?.supplierGstin ?? r.books?.supplierGstin) === gstin)
    .filter((r) => !needle || matchesSearch(r, needle));
  const start = (q.page - 1) * q.pageSize;
  const page = all.slice(start, start + q.pageSize);
  const drafts = await waitingDrafts(ctx, page.flatMap((r) => (r.status === 'portal_only' && r.portal ? [r.portal] : [])));
  return {
    data: page.map((r) => (r.status === 'portal_only' ? { ...r, draftBillId: drafts.get(r.key) ?? null } : r)),
    page: q.page,
    pageSize: q.pageSize,
    total: all.length,
    totalPages: Math.max(1, Math.ceil(all.length / q.pageSize)),
    summary: buildSummary(ev),
  };
}

/** K2: the bills only the supplier reported that are already in the app as a draft, by 2B row key. */
async function waitingDrafts(ctx: GstCtx, portal: Array<{ rowKey: string; supplierGstin: string; docNumber: string }>): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (portal.length === 0) return out;
  const bills = (await purchaseImport.listBillsByNumber(ctx, portal.map((p) => p.docNumber))).filter((b) => b.status === 'draft');
  if (bills.length === 0) return out;
  const gstins = new Map((await mastersService.listPartiesForReports(ctx.client, ctx.companyId)).map((p) => [p.id, p.gstin?.toUpperCase() ?? null]));
  for (const p of portal) {
    const bill = bills.find((b) => b.key === purchaseImport.billNumberKey(p.docNumber) && gstins.get(b.supplierId) === p.supplierGstin.toUpperCase());
    if (bill) out.set(p.rowKey, bill.id);
  }
  return out;
}

export function findRow(ev: Evaluation, rowKey: string): EvalRow | undefined {
  return ev.rows.find((r) => r.engine.rowKey === rowKey);
}

export async function listCandidates(ctx: GstCtx, q: ItcCandidateQuery): Promise<{ items: ItcCandidate[] }> {
  const ev = await evaluate(ctx, q.period);
  const portal = ev.portalRows.get(q.rowKey);
  if (!portal) throw gstItcRowNotFound();
  const needle = q.search?.toLowerCase();
  const items = ev.freeBooks
    .filter((b) => b.doc.supplierGstin === portal.supplierGstin.toUpperCase())
    .map(toBooksView)
    .filter((b) => !needle || [b.number, b.supplierBillNumber, b.supplierName].some((f) => typeof f === 'string' && f.toLowerCase().includes(needle)));
  return { items };
}

// ------------------------------------------------------------------ decisions (D5)

async function audit(ctx: GstCtx, action: string, summary: Record<string, unknown>): Promise<void> {
  await recordOn(
    ctx.client,
    { action, scopeType: 'company', scopeId: ctx.companyId, companyId: ctx.companyId, entityType: 'gst_itc_decision', entityId: ctx.companyId, summary },
    ctx.actor,
  );
}

async function requirePeriod(ctx: GstCtx, rowKey: string): Promise<string> {
  const period = await repo.findRowPeriod(ctx.client, ctx.companyId, rowKey);
  if (!period) throw gstItcRowNotFound();
  return period;
}

export async function setDecision(ctx: GstCtx, rowKey: string, body: SetItcDecisionBody): Promise<ItcMatchRow> {
  const period = await requirePeriod(ctx, rowKey);
  const ev = await evaluate(ctx, period, { skipDecision: rowKey });
  const current = findRow(ev, rowKey);
  const portal = ev.portalRows.get(rowKey);
  if (!current || !portal) throw gstItcRowNotFound();
  const base = current.engine.status; // the engine's view of this row without its own decision

  let documentType: SetItcDecisionBody['documentType'] = undefined;
  let documentId: string | undefined;
  if (body.action === 'link') {
    if (!body.documentType || !body.documentId) throw gstItcDecisionInvalid('document_required');
    const doc = ev.windowBooks.get(docKey(body.documentType, body.documentId));
    if (!doc) throw gstItcDocumentNotFound();
    if (doc.doc.supplierGstin !== portal.supplierGstin.toUpperCase()) throw gstItcDecisionInvalid('supplier_mismatch');
    const holder = await repo.findDecisionByDocument(ctx.client, ctx.companyId, body.documentType, body.documentId);
    if (holder && holder.rowKey !== rowKey) {
      if (holder.live) throw gstItcDocumentTaken(holder.rowKey);
      await repo.deleteDecision(ctx.client, ctx.companyId, holder.rowKey); // a leftover from a discarded upload
    }
    documentType = body.documentType;
    documentId = body.documentId;
  } else if (body.action === 'accept') {
    if (base !== 'probable' && base !== 'mismatch') throw gstItcDecisionInvalid('nothing_to_accept');
  } else {
    if (!body.reason) throw gstItcDecisionInvalid('reason_required');
    if (base !== 'portal_only') throw gstItcDecisionInvalid('not_portal_only');
  }

  try {
    await repo.upsertDecision(ctx.client, ctx.companyId, {
      rowKey,
      action: body.action,
      documentType: documentType ?? null,
      documentId: documentId ?? null,
      reason: body.action === 'ignore' ? (body.reason ?? null) : null,
      note: body.note && body.note !== '' ? body.note : null,
      userId: ctx.actor.userId,
    });
  } catch (error) {
    if ((error as { code?: string }).code === '23505') throw gstItcDocumentTaken(rowKey);
    throw error;
  }
  await audit(ctx, AUDIT_ACTIONS.GST_ITC_DECISION_SET, {
    rowKey,
    action: body.action,
    ...(documentId ? { documentId, documentType } : {}),
    ...(body.action === 'ignore' ? { reason: body.reason } : {}),
  });
  return rowAfter(ctx, period, rowKey);
}

async function rowAfter(ctx: GstCtx, period: string, rowKey: string): Promise<ItcMatchRow> {
  const ev = await evaluate(ctx, period);
  const row = findRow(ev, rowKey);
  if (!row) throw gstItcRowNotFound();
  return toRow(ev, row);
}

export async function clearDecision(ctx: GstCtx, rowKey: string): Promise<ItcMatchRow> {
  const period = await requirePeriod(ctx, rowKey);
  const existing = await repo.findDecision(ctx.client, ctx.companyId, rowKey);
  if (!existing) throw gstItcRowNotFound();
  await repo.deleteDecision(ctx.client, ctx.companyId, rowKey);
  await audit(ctx, AUDIT_ACTIONS.GST_ITC_DECISION_CLEARED, { rowKey, action: existing.action });
  return rowAfter(ctx, period, rowKey);
}
