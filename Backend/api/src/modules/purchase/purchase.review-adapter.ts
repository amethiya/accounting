import { INDIAN_STATES, stateKindOf, type PurchaseDocType, type ReviewSnapshot } from '@books/shared';
import { Decimal } from 'decimal.js';

import { BILL_SPEC, post as postBill } from './purchase.bills.service.js';
import * as repo from './purchase.documents.repository.js';
import * as core from './purchase.documents.service.js';
import type { PurchaseTypeSpec } from './purchase.types.js';
import { AppError } from '../../common/errors.js';
import * as accountingService from '../accounting/accounting.service.js';
import { lotsLabel } from '../inventory/inventory.service.js';
import * as mastersService from '../masters/masters.service.js';
import { registerReviewAdapter, type ReviewAdapter, type ReviewCtx } from '../review/review.service.js';

/**
 * T-1403 D1-D5: the review adapter FACTORY for purchase documents. `makePurchaseReviewAdapter(type, spec, ops)`
 * builds a T-1001 `ReviewAdapter` for any purchase `doc_type`; T-1404 and T-1405 register their types through
 * `registerPurchaseReviewType`. This ticket registers `purchase_bill` with `numbering: 'on_approve'`
 * (Q-PUR-01 A): the internal number is allocated by the posting path inside the approval transaction.
 *
 * The document is the purchase document itself (`documentId` = its id, `documentVersion` = its `version`).
 */

export interface PurchaseReviewOps {
  /** `on_approve` for a bill (numbered by `post`); `on_submit` for orders and debit notes (T-1404, T-1405). */
  numbering: 'on_approve' | 'on_submit';
  /** The type's posting path. Runs in the engine's transaction; the direct-post gate lives in the controller. */
  post(ctx: ReviewCtx, id: string, body: { expectedVersion: number }): Promise<unknown>;
  /** Type-specific snapshot additions on top of the common ones. */
  snapshotExtension?(ctx: ReviewCtx, header: repo.HeaderRow, lines: repo.LineRow[]): Promise<PurchaseSnapshotExtension>;
}

type SnapshotField = ReviewSnapshot['fields'][number];
type SnapshotColumn = ReviewSnapshot['tables'][number]['columns'][number];
type SnapshotCell = ReviewSnapshot['tables'][number]['rows'][number]['cells'][string];

export interface PurchaseSnapshotExtension {
  omitFields?: string[];
  fields?: SnapshotField[];
  columns?: SnapshotColumn[];
  cells?: Map<number, Record<string, SnapshotCell>>;
}

const CANCELLED_REASON = 'Cancelled before approval';

async function loadHeader(ctx: ReviewCtx, type: PurchaseDocType, id: string, lock: boolean): Promise<repo.HeaderRow> {
  const header = await repo.findHeader(ctx.client, ctx.companyId, id, lock);
  if (!header || header.docType !== type) throw new AppError('REVIEW_DOCUMENT_NOT_FOUND');
  return header;
}

const stateName = (code: string): string | null => INDIAN_STATES.find((s) => s.code === code)?.name ?? null;
const yesNo = (b: boolean): string => (b ? 'yes' : 'no');

function discountText(l: repo.LineRow): string | null {
  if (!l.discountKind || l.discountValue === null) return null;
  const value = new Decimal(l.discountValue);
  return l.discountKind === 'percent' ? `${value.toFixed()} %` : `₹ ${value.toFixed(2)}`;
}

function snapshotOf(
  type: PurchaseDocType,
  header: repo.HeaderRow,
  lines: repo.LineRow[],
  purchaseLedgerName: string | null,
  attachmentCount: number,
  ext: PurchaseSnapshotExtension = {},
): ReviewSnapshot {
  const L = `review.${type}`;
  const intra = header.taxRegime === 'intra';
  const ut = intra ? stateKindOf(header.placeOfSupply) === 'ut' : false;
  const text = (key: string, value: string | null): SnapshotField => ({ key, labelKey: `${L}.field.${key}`, kind: 'text', value, display: null });
  const omit = new Set(ext.omitFields ?? []);
  return {
    schemaVersion: 1,
    fields: ([
      {
        key: 'supplier',
        labelKey: `${L}.field.supplier`,
        kind: 'ref',
        value: header.supplierId,
        display: `${header.supplierName} (${header.supplierGstin ?? 'Unregistered'})`,
      },
      text('supplierBillNumber', header.supplierBillNumber),
      { key: 'supplierBillDate', labelKey: `${L}.field.supplierBillDate`, kind: 'date', value: header.supplierBillDate, display: null },
      { key: 'date', labelKey: `${L}.field.date`, kind: 'date', value: header.date, display: null },
      { key: 'dueDate', labelKey: `${L}.field.dueDate`, kind: 'date', value: header.dueDate, display: null },
      { key: 'placeOfSupply', labelKey: `${L}.field.placeOfSupply`, kind: 'enum', value: header.placeOfSupply, display: stateName(header.placeOfSupply) },
      { key: 'pricesIncludeTax', labelKey: `${L}.field.pricesIncludeTax`, kind: 'enum', value: yesNo(header.pricesIncludeTax), display: null },
      { key: 'purchaseLedger', labelKey: `${L}.field.purchaseLedger`, kind: 'ref', value: header.purchaseLedgerId, display: purchaseLedgerName },
      { key: 'supplierBillTotal', labelKey: `${L}.field.supplierBillTotal`, kind: 'money', value: header.supplierBillTotal, display: null },
      { key: 'attachments', labelKey: `${L}.field.attachments`, kind: 'number', value: String(attachmentCount), display: null },
      text('notes', header.notes),
      ...(ext.fields ?? []),
    ] satisfies SnapshotField[]).filter((f) => !omit.has(f.key)),
    tables: [
      {
        key: 'lines',
        labelKey: `${L}.table.lines`,
        columns: [
          { key: 'item', labelKey: `${L}.column.item`, kind: 'ref' },
          { key: 'hsn', labelKey: `${L}.column.hsn`, kind: 'text' },
          { key: 'quantity', labelKey: `${L}.column.quantity`, kind: 'number' },
          ...(lines.some((l) => Number(l.freeQuantity) > 0) ? [{ key: 'free', labelKey: 'review.common.column.free', kind: 'number' as const }] : []),
          { key: 'unit', labelKey: `${L}.column.unit`, kind: 'text' },
          { key: 'rate', labelKey: `${L}.column.rate`, kind: 'money' },
          { key: 'discount', labelKey: `${L}.column.discount`, kind: 'text' },
          { key: 'taxable', labelKey: `${L}.column.taxable`, kind: 'money' },
          { key: 'gstRate', labelKey: `${L}.column.gstRate`, kind: 'number' },
          { key: 'tax', labelKey: `${L}.column.tax`, kind: 'money' },
          { key: 'cess', labelKey: `${L}.column.cess`, kind: 'money' },
          { key: 'rcm', labelKey: `${L}.column.rcm`, kind: 'enum' },
          { key: 'itc', labelKey: `${L}.column.itc`, kind: 'enum' },
          { key: 'total', labelKey: `${L}.column.total`, kind: 'money' },
          // Only when used, so a company without batches never sees an empty column.
          ...(lines.some((l) => l.lots.length > 0) ? [{ key: 'lots', labelKey: 'review.common.column.lots', kind: 'text' as const }] : []),
          ...(ext.columns ?? []),
        ],
        rows: lines.map((l) => ({
          key: `l${l.lineNo}`,
          cells: {
            item: { value: l.itemId, display: l.itemName },
            hsn: { value: l.hsnCode, display: null },
            quantity: { value: l.quantity, display: null },
            ...(Number(l.freeQuantity) > 0 ? { free: { value: l.freeQuantity, display: null } } : {}),
            unit: { value: l.unit, display: null },
            rate: { value: l.rate, display: null },
            discount: { value: discountText(l), display: null },
            taxable: { value: l.taxableAmount, display: null },
            gstRate: { value: l.taxRate, display: null },
            tax: {
              value: (intra ? new Decimal(l.cgstAmount).plus(l.sgstAmount) : new Decimal(l.igstAmount)).toFixed(2),
              display: null,
            },
            cess: { value: l.cessAmount, display: null },
            rcm: { value: yesNo(l.reverseCharge), display: null },
            itc: { value: l.itcEligibility, display: null },
            total: { value: l.lineTotal, display: null },
            ...(l.lots.length > 0 ? { lots: { value: lotsLabel(l.lots), display: null } } : {}),
            ...(ext.cells?.get(l.lineNo) ?? {}),
          },
        })),
      },
    ],
    totals: [
      { key: 'taxable', labelKey: `${L}.total.taxable`, value: header.taxableTotal },
      { key: 'cgst', labelKey: `${L}.total.cgst`, value: header.cgstTotal },
      ut ? { key: 'utgst', labelKey: `${L}.total.utgst`, value: header.sgstTotal } : { key: 'sgst', labelKey: `${L}.total.sgst`, value: header.sgstTotal },
      { key: 'igst', labelKey: `${L}.total.igst`, value: header.igstTotal },
      { key: 'cess', labelKey: `${L}.total.cess`, value: header.cessTotal },
      { key: 'rcmTax', labelKey: `${L}.total.rcmTax`, value: header.rcmTaxTotal },
      { key: 'itc', labelKey: `${L}.total.itc`, value: header.itcTotal },
      { key: 'costTax', labelKey: `${L}.total.costTax`, value: header.costTaxTotal },
      { key: 'roundOff', labelKey: `${L}.total.roundOff`, value: header.roundOff },
      { key: 'grandTotal', labelKey: `${L}.total.grandTotal`, value: header.grandTotal },
    ],
  };
}

/** D1: one adapter factory for every purchase type. */
export function makePurchaseReviewAdapter(type: PurchaseDocType, spec: PurchaseTypeSpec, ops: PurchaseReviewOps): ReviewAdapter {
  return {
    type: type as ReviewAdapter['type'],
    module: 'purchase',
    numbering: ops.numbering,

    async load(ctx, documentId, opts) {
      const header = await loadHeader(ctx, type, documentId, opts.lock);
      const lines = await repo.listLines(ctx.client, ctx.companyId, documentId);
      const [ledger] = header.purchaseLedgerId ? await mastersService.getPostingLedgers(ctx.client, ctx.companyId, [header.purchaseLedgerId]) : [];
      const attachments = await repo.listAttachments(ctx.client, ctx.companyId, [documentId]);
      const ext = ops.snapshotExtension ? await ops.snapshotExtension(ctx, header, lines) : {};
      // D5: the supplier bill number (raw, at most 40) is the queue description, else the notes.
      const description = header.supplierBillNumber?.slice(0, 40) || header.notes?.slice(0, 200) || null;
      return {
        status: header.status === 'draft' ? 'editable' : 'final',
        version: header.version,
        authorId: header.createdBy,
        snapshot: snapshotOf(type, header, lines, ledger?.name ?? null, attachments.length, ext),
        summary: {
          description,
          counterpartyName: header.supplierName.slice(0, 200),
          documentDate: header.date,
          amount: header.grandTotal,
          documentNumber: header.number,
        },
      };
    },

    /**
     * D3: T-1402's validation in `post` mode, so a posted duplicate supplier bill and a missing supplier bill
     * number block a submit and an approval. An over-conversion stays a warning here (the posting path still
     * refuses it); warnings map 1:1 and make bulk approve skip the bill (Q-REV-09 A).
     */
    async validate(ctx, documentId) {
      const header = await loadHeader(ctx, type, documentId, false);
      const lines = await repo.listLines(ctx.client, ctx.companyId, documentId);
      const issues = await core.validate(ctx, spec, header, lines, 'post');
      const over = issues.blocking.filter((i) => i.code === 'PURCHASE_CONVERSION_EXCEEDS_REMAINING');
      const blocking = issues.blocking.filter((i) => i.code !== 'PURCHASE_CONVERSION_EXCEEDS_REMAINING');
      const params = (p: unknown) => (p ? { params: p as Record<string, string | number> } : {});
      return {
        blocking: blocking.map((i) => ({ reason: i.code as never, ...params(i.params) })),
        warnings: [...issues.warnings, ...over].map((w) => ({ code: w.code, ...params(w.params) })),
      };
    },

    /** No write, no allocation: the voucher is previewed without a number. */
    async toVoucher(ctx, documentId) {
      const header = await loadHeader(ctx, type, documentId, false);
      const lines = await repo.listLines(ctx.client, ctx.companyId, documentId);
      return core.previewOf(ctx, spec, header, lines, await core.loadEnvironment(ctx));
    },

    /**
     * D2: a bill gets no number here (validation has already run in the engine); an `on_submit` type
     * allocates, unless the document already has a number (a resubmit after a return).
     */
    async onSubmitted(ctx, documentId) {
      if (ops.numbering !== 'on_submit') return {};
      const header = await loadHeader(ctx, type, documentId, true);
      if (header.number) return { documentNumber: header.number };
      let financialYear: { id: string; token: string };
      try {
        ({ financialYear } = await accountingService.assertDocumentDate(ctx, header.date));
      } catch (err) {
        if (!(err instanceof AppError)) throw err;
        throw new AppError('REVIEW_SUBMIT_BLOCKED', { reason: err.reason, ...(err.params ?? {}) }, { wraps: err, cause: err });
      }
      const assigned = await core.allocateNumber(ctx, spec, header, financialYear);
      await repo.updateHeader(
        ctx.client,
        ctx.companyId,
        documentId,
        { number: assigned.number, seriesKey: assigned.seriesKey, seriesSeq: String(assigned.seq), financialYearId: financialYear.id },
        ctx.actor.userId,
      );
      return { documentNumber: assigned.number };
    },

    /** D3: posts through the type's single posting path at the version just locked; the number is allocated there. */
    async onApproved(ctx, documentId) {
      const header = await loadHeader(ctx, type, documentId, true);
      await ops.post(ctx, documentId, { expectedVersion: header.version });
      const posted = await loadHeader(ctx, type, documentId, false);
      const [voucher] = posted.voucherId ? await accountingService.getVoucherRefs(ctx.client, ctx.companyId, [posted.voucherId]) : [];
      return {
        ...(posted.voucherId ? { voucherId: posted.voucherId } : {}),
        ...(voucher?.number ? { voucherNumber: voucher.number } : {}),
        ...(posted.number ? { documentNumber: posted.number } : {}),
      };
    },

    /** D3: an unnumbered document is discarded; a numbered one (an `on_submit` type) is voided and keeps its number. */
    async onDiscarded(ctx, documentId, opts) {
      const header = await loadHeader(ctx, type, documentId, true);
      core.assertState(header, 'draft', 'discarded');
      const lines = await repo.listLines(ctx.client, ctx.companyId, documentId);
      if (header.number === null) {
        await repo.markDiscarded(ctx.client, ctx.companyId, documentId, ctx.actor.userId);
        await core.audit(ctx, 'discarded', header, lines.length);
        return 'discarded';
      }
      const reason = opts.reason ?? CANCELLED_REASON;
      await repo.markVoided(ctx.client, ctx.companyId, documentId, ctx.actor.userId, reason);
      await core.audit(ctx, 'voided', header, lines.length, { reason });
      return 'voided';
    },
  };
}

const adapters = new Map<string, ReviewAdapter>();

/** Builds, registers with the engine and remembers the adapter of one purchase type. T-1404 and T-1405 call it for theirs. */
export function registerPurchaseReviewType(type: PurchaseDocType, spec: PurchaseTypeSpec, ops: PurchaseReviewOps): ReviewAdapter {
  const adapter = makePurchaseReviewAdapter(type, spec, ops);
  registerReviewAdapter(adapter);
  adapters.set(type, adapter);
  return adapter;
}

/** The registered adapter of a purchase type, or undefined when the type is not under review yet. */
export function purchaseReviewAdapterOf(type: string): ReviewAdapter | undefined {
  return adapters.get(type);
}

export const purchaseBillAdapter = registerPurchaseReviewType('purchase_bill', BILL_SPEC, { numbering: 'on_approve', post: postBill });
