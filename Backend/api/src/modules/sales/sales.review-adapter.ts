import { INDIAN_STATES, stateKindOf, type ReviewSnapshot, type SalesDocType } from '@books/shared';
import { Decimal } from 'decimal.js';

import * as repo from './sales.documents.repository.js';
import * as core from './sales.documents.service.js';
import { INVOICE_SPEC, post as postInvoice } from './sales.invoices.service.js';
import type { SalesTypeSpec } from './sales.types.js';
import { AppError } from '../../common/errors.js';
import * as accountingService from '../accounting/accounting.service.js';
import { lotsLabel } from '../inventory/inventory.service.js';
import * as mastersService from '../masters/masters.service.js';
import { registerReviewAdapter, type ReviewAdapter, type ReviewCtx } from '../review/review.service.js';

/**
 * T-1303 D1-D5: the review adapter FACTORY for sales documents. `makeSalesReviewAdapter(type, spec, ops)`
 * builds a T-1001 `ReviewAdapter` for any sales `doc_type`; T-1304 and T-1305 register their types
 * through `registerSalesReviewType` with their own `post`. This ticket registers `sales_invoice` only.
 *
 * The document is the sales document itself (`documentId` = its id, `documentVersion` = its `version`).
 * It is numbered ON SUBMIT (Q-REV-03 A): the number is handed out before review and survives a
 * return or a withdraw. Approval posts the voucher and the stock through the type's `post`, inside
 * the engine's transaction (the single posting path, T-1001 D8). The direct-post gate lives in the
 * controller, so the engine's authority check is the only gate on this path.
 */

export interface SalesReviewOps {
  /** The type's posting path (T-1302 `post`): voucher, stock, status. Runs in the engine's transaction. */
  post(ctx: ReviewCtx, id: string, body: { expectedVersion: number }): Promise<unknown>;
  /** T-1305: validate in this mode (default `draft`). Credit notes use `post`, so an over-credit blocks a submit. */
  validateMode?: 'draft' | 'post';
  /** T-1305: runs before the validation, in the same transaction (a credit note locks its invoice here). */
  beforeValidate?(ctx: ReviewCtx, header: repo.HeaderRow, lines: repo.LineRow[]): Promise<void>;
  /** T-1305: type-specific snapshot additions (fields, line columns and cells), on top of the common ones. */
  snapshotExtension?(ctx: ReviewCtx, header: repo.HeaderRow, lines: repo.LineRow[]): Promise<SalesSnapshotExtension>;
}

type SnapshotField = ReviewSnapshot['fields'][number];
type SnapshotColumn = ReviewSnapshot['tables'][number]['columns'][number];
type SnapshotCell = ReviewSnapshot['tables'][number]['rows'][number]['cells'][string];

export interface SalesSnapshotExtension {
  /** Common field keys that do not apply to the type. */
  omitFields?: string[];
  fields?: SnapshotField[];
  /** Appended to the lines table. */
  columns?: SnapshotColumn[];
  /** Extra cells per line number. */
  cells?: Map<number, Record<string, SnapshotCell>>;
}

const CANCELLED_REASON = 'Cancelled before approval';

async function loadHeader(ctx: ReviewCtx, type: SalesDocType, id: string, lock: boolean): Promise<repo.HeaderRow> {
  const header = await repo.findHeader(ctx.client, ctx.companyId, id, lock);
  if (!header || header.docType !== type) throw new AppError('REVIEW_DOCUMENT_NOT_FOUND');
  return header;
}

const stateName = (code: string): string | null => INDIAN_STATES.find((s) => s.code === code)?.name ?? null;

function discountText(l: repo.LineRow): string | null {
  if (!l.discountKind || l.discountValue === null) return null;
  const value = new Decimal(l.discountValue);
  return l.discountKind === 'percent' ? `${value.toFixed()} %` : `₹ ${value.toFixed(2)}`;
}

function snapshotOf(type: SalesDocType, header: repo.HeaderRow, lines: repo.LineRow[], salesLedgerName: string | null, ext: SalesSnapshotExtension = {}): ReviewSnapshot {
  const L = `review.${type}`;
  const intra = header.taxRegime === 'intra';
  const ut = header.supplierStateCode ? stateKindOf(header.supplierStateCode) === 'ut' : false;
  const text = (key: string, value: string | null) => ({ key, labelKey: `${L}.field.${key}`, kind: 'text' as const, value, display: null });
  const omit = new Set(ext.omitFields ?? []);
  return {
    schemaVersion: 1,
    fields: ([
      text('number', header.number),
      { key: 'date', labelKey: `${L}.field.date`, kind: 'date', value: header.date, display: null },
      { key: 'dueDate', labelKey: `${L}.field.dueDate`, kind: 'date', value: header.dueDate, display: null },
      {
        key: 'customer',
        labelKey: `${L}.field.customer`,
        kind: 'ref',
        value: header.customerId,
        display: header.customerGstin ? `${header.customerName} (${header.customerGstin})` : header.customerName,
      },
      { key: 'placeOfSupply', labelKey: `${L}.field.placeOfSupply`, kind: 'enum', value: header.placeOfSupply, display: stateName(header.placeOfSupply) },
      { key: 'pricesIncludeTax', labelKey: `${L}.field.pricesIncludeTax`, kind: 'enum', value: header.pricesIncludeTax ? 'yes' : 'no', display: null },
      { key: 'salesLedger', labelKey: `${L}.field.salesLedger`, kind: 'ref', value: header.salesLedgerId, display: salesLedgerName },
      text('customerReference', header.customerReference),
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
          { key: 'total', labelKey: `${L}.column.total`, kind: 'money' },
          // Only when used, so a company without batches never sees an empty column.
          ...(lines.some((l) => l.lots.length > 0) ? [{ key: 'lots', labelKey: 'review.common.column.lots', kind: 'text' as const }] : []),
          ...(ext.columns ?? []),
        ],
        // Stable row keys across edits: the line number (the lines are replaced, never re-ordered silently).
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
      { key: 'roundOff', labelKey: `${L}.total.roundOff`, value: header.roundOff },
      { key: 'grandTotal', labelKey: `${L}.total.grandTotal`, value: header.grandTotal },
    ],
  };
}

/** D1: one adapter factory for every sales type. */
export function makeSalesReviewAdapter(type: SalesDocType, spec: SalesTypeSpec, ops: SalesReviewOps): ReviewAdapter {
  return {
    type: type as ReviewAdapter['type'],
    module: 'sales',
    numbering: 'on_submit',

    async load(ctx, documentId, opts) {
      const header = await loadHeader(ctx, type, documentId, opts.lock);
      const lines = await repo.listLines(ctx.client, ctx.companyId, documentId);
      const [ledger] = header.salesLedgerId ? await mastersService.getPostingLedgers(ctx.client, ctx.companyId, [header.salesLedgerId]) : [];
      const description = header.notes?.slice(0, 200) || header.customerReference?.slice(0, 200) || null;
      const ext = ops.snapshotExtension ? await ops.snapshotExtension(ctx, header, lines) : {};
      return {
        status: header.status === 'draft' ? 'editable' : 'final',
        version: header.version,
        authorId: header.createdBy,
        snapshot: snapshotOf(type, header, lines, ledger?.name ?? null, ext),
        summary: {
          description,
          counterpartyName: header.customerName.slice(0, 200),
          documentDate: header.date,
          amount: header.grandTotal,
          documentNumber: header.number,
        },
      };
    },

    /** D3: T-1302's validation, blocking issues as reasons, warnings 1:1. Includes the date rules (period lock, books start). */
    async validate(ctx, documentId) {
      const header = await loadHeader(ctx, type, documentId, false);
      const lines = await repo.listLines(ctx.client, ctx.companyId, documentId);
      if (ops.beforeValidate) await ops.beforeValidate(ctx, header, lines);
      const issues = await core.validate(ctx, spec, header, lines, ops.validateMode ?? 'draft');
      return {
        blocking: issues.blocking.map((i) => ({ reason: i.code as never, ...(i.params ? { params: i.params as Record<string, string | number> } : {}) })),
        warnings: issues.warnings.map((w) => ({ code: w.code, ...(w.params ? { params: w.params as Record<string, string | number> } : {}) })),
      };
    },

    /** No write, no allocation. */
    async toVoucher(ctx, documentId) {
      const header = await loadHeader(ctx, type, documentId, false);
      return core.previewOf(ctx, spec, header, await core.loadEnvironment(ctx));
    },

    /** D2: the number is allocated here, unless the document already has one (a resubmit after a return). */
    async onSubmitted(ctx, documentId) {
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
      await repo.markNumbered(ctx.client, ctx.companyId, documentId, {
        number: assigned.number,
        seriesKey: assigned.seriesKey,
        seriesSeq: assigned.seq,
        financialYearId: financialYear.id,
        updatedBy: ctx.actor.userId,
      });
      return { documentNumber: assigned.number };
    },

    /** D3: posts through the type's single posting path at the version just locked. */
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

    /** D3: a numbered document is voided (the number stays in the register), an unnumbered one discarded. */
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

/** Builds, registers with the engine and remembers the adapter of one sales type. T-1304 and T-1305 call it for theirs. */
export function registerSalesReviewType(type: SalesDocType, spec: SalesTypeSpec, ops: SalesReviewOps): ReviewAdapter {
  const adapter = makeSalesReviewAdapter(type, spec, ops);
  registerReviewAdapter(adapter);
  adapters.set(type, adapter);
  return adapter;
}

/** The registered adapter of a sales type, or undefined when the type is not under review yet. */
export function salesReviewAdapterOf(type: string): ReviewAdapter | undefined {
  return adapters.get(type);
}

export const salesInvoiceAdapter = registerSalesReviewType('sales_invoice', INVOICE_SPEC, { post: postInvoice });
