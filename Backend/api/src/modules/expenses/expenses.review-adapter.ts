import { INDIAN_STATES, stateKindOf, type ExpenseIssue, type ReviewSnapshot } from '@books/shared';
import { Decimal } from 'decimal.js';

import * as repo from './expenses.documents.repository.js';
import * as core from './expenses.documents.service.js';
import { AppError } from '../../common/errors.js';
import * as accountingService from '../accounting/accounting.service.js';
import * as mastersService from '../masters/masters.service.js';
import { registerReviewAdapter, type ReviewAdapter, type ReviewCtx } from '../review/review.service.js';

/**
 * T-1504 D1-D5: the review adapter for expenses (type `expense`, numbered on approval, Q-EXP-06 A).
 * The document is the expense itself (`documentId` = its id, `documentVersion` = its `version`). Approval
 * posts through T-1503's single `post` path inside the engine's transaction; the direct-post gate lives in
 * the controller, so the engine path never meets it.
 */

type SnapshotField = ReviewSnapshot['fields'][number];

const L = 'review.expense';
const stateName = (code: string): string | null => INDIAN_STATES.find((s) => s.code === code)?.name ?? null;
const yesNo = (b: boolean): string => (b ? 'yes' : 'no');

async function loadHeader(ctx: ReviewCtx, id: string, lock: boolean): Promise<repo.HeaderRow> {
  const header = await repo.findHeader(ctx.client, ctx.companyId, id, lock);
  if (!header) throw new AppError('REVIEW_DOCUMENT_NOT_FOUND');
  return header;
}

const params = (p: unknown) => (p ? { params: p as Record<string, string | number> } : {});
const toReason = (i: ExpenseIssue) => ({ reason: i.code as never, ...params(i.params) });

function snapshotOf(
  header: repo.HeaderRow,
  lines: repo.LineRow[],
  names: Map<string, string>,
  receiptCount: number,
): ReviewSnapshot {
  const intra = header.taxRegime === 'intra';
  const ut = intra ? stateKindOf(header.placeOfSupply) === 'ut' : false;
  const text = (key: string, value: string | null): SnapshotField => ({ key, labelKey: `${L}.field.${key}`, kind: 'text', value, display: null });
  const vendorText = header.vendorSnapshotName ? `${header.vendorSnapshotName} (${header.vendorSnapshotGstin ?? 'Unregistered'})` : null;
  return {
    schemaVersion: 1,
    fields: [
      { key: 'date', labelKey: `${L}.field.date`, kind: 'date', value: header.date, display: null },
      { key: 'paymentMode', labelKey: `${L}.field.paymentMode`, kind: 'enum', value: header.paymentMode, display: null },
      { key: 'paidFrom', labelKey: `${L}.field.paidFrom`, kind: 'ref', value: header.paidFromLedgerId, display: header.paidFromLedgerId ? (names.get(header.paidFromLedgerId) ?? null) : null },
      header.partyId
        ? { key: 'party', labelKey: `${L}.field.party`, kind: 'ref', value: header.partyId, display: vendorText }
        : { key: 'party', labelKey: `${L}.field.party`, kind: 'ref', value: null, display: null },
      text('vendor', header.partyId ? null : vendorText),
      text('vendorBillNumber', header.vendorBillNumber),
      { key: 'vendorBillDate', labelKey: `${L}.field.vendorBillDate`, kind: 'date', value: header.vendorBillDate, display: null },
      { key: 'dueDate', labelKey: `${L}.field.dueDate`, kind: 'date', value: header.dueDate, display: null },
      { key: 'placeOfSupply', labelKey: `${L}.field.placeOfSupply`, kind: 'enum', value: header.placeOfSupply, display: stateName(header.placeOfSupply) },
      { key: 'pricesIncludeTax', labelKey: `${L}.field.pricesIncludeTax`, kind: 'enum', value: yesNo(header.pricesIncludeTax), display: null },
      text('reference', header.reference),
      { key: 'receipts', labelKey: `${L}.field.receipts`, kind: 'number', value: String(receiptCount), display: null },
      text('notes', header.notes),
    ],
    tables: [
      {
        key: 'lines',
        labelKey: `${L}.table.lines`,
        columns: [
          { key: 'category', labelKey: `${L}.column.category`, kind: 'ref' },
          { key: 'ledger', labelKey: `${L}.column.ledger`, kind: 'ref' },
          { key: 'description', labelKey: `${L}.column.description`, kind: 'text' },
          { key: 'amount', labelKey: `${L}.column.amount`, kind: 'money' },
          { key: 'taxable', labelKey: `${L}.column.taxable`, kind: 'money' },
          { key: 'gstRate', labelKey: `${L}.column.gstRate`, kind: 'number' },
          { key: 'tax', labelKey: `${L}.column.tax`, kind: 'money' },
          { key: 'cess', labelKey: `${L}.column.cess`, kind: 'money' },
          { key: 'rcm', labelKey: `${L}.column.rcm`, kind: 'enum' },
          { key: 'itc', labelKey: `${L}.column.itc`, kind: 'enum' },
          { key: 'total', labelKey: `${L}.column.total`, kind: 'money' },
        ],
        rows: lines.map((l) => ({
          key: `l${l.lineNo}`,
          cells: {
            category: { value: l.categoryId, display: l.categoryName },
            ledger: { value: l.ledgerId, display: names.get(l.ledgerId) ?? null },
            description: { value: l.description, display: null },
            amount: { value: l.amount, display: null },
            taxable: { value: l.taxableAmount, display: null },
            // No rate: the cell is empty and `display` stays null (no English text is stored); the web labels a null rate.
            gstRate: { value: l.taxRateId ? l.taxRate : null, display: null },
            tax: { value: (intra ? new Decimal(l.cgstAmount).plus(l.sgstAmount) : new Decimal(l.igstAmount)).toFixed(2), display: null },
            cess: { value: l.cessAmount, display: null },
            rcm: { value: yesNo(l.reverseCharge), display: null },
            itc: { value: l.itcEligibility, display: null },
            total: { value: l.lineTotal, display: null },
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

export const expenseReviewAdapter: ReviewAdapter = {
  type: 'expense',
  module: 'expenses',
  numbering: 'on_approve',

  async load(ctx, documentId, opts) {
    const header = await loadHeader(ctx, documentId, opts.lock);
    const lines = await repo.listLines(ctx.client, ctx.companyId, documentId);
    const ledgerIds = [...new Set([...lines.map((l) => l.ledgerId), ...(header.paidFromLedgerId ? [header.paidFromLedgerId] : [])])];
    const names = new Map((await mastersService.getPostingLedgers(ctx.client, ctx.companyId, ledgerIds)).map((l) => [l.id, l.name]));
    const receiptCount = await repo.countLiveReceipts(ctx.client, ctx.companyId, documentId);
    // D5: the first line's category (plus " +n"), else the notes.
    const first = lines[0]?.categoryName;
    const description = first ? (lines.length > 1 ? `${first} +${lines.length - 1}` : first).slice(0, 200) : (header.notes?.slice(0, 200) ?? null);
    return {
      status: header.status === 'draft' ? 'editable' : 'final',
      version: header.version,
      authorId: header.createdBy,
      snapshot: snapshotOf(header, lines, names, receiptCount),
      summary: {
        description,
        counterpartyName: header.vendorSnapshotName ? header.vendorSnapshotName.slice(0, 200) : null,
        documentDate: header.date,
        amount: header.grandTotal,
        documentNumber: header.number,
      },
    };
  },

  async validate(ctx, documentId) {
    const issues = await core.validate(ctx, documentId, 'post');
    return {
      blocking: issues.blocking.map(toReason),
      warnings: issues.warnings.map((w) => ({ code: w.code, ...params(w.params) })),
    };
  },

  /** No write, no allocation: the voucher is previewed without a number. */
  async toVoucher(ctx, documentId) {
    const header = await loadHeader(ctx, documentId, false);
    const lines = await repo.listLines(ctx.client, ctx.companyId, documentId);
    return core.previewOf(ctx, header, lines, await core.loadEnvironment(ctx));
  },

  /** D2: no number; a blocking issue refuses the submit with its reason wrapped. */
  async onSubmitted(ctx, documentId) {
    const issues = await core.validate(ctx, documentId, 'post');
    const first = issues.blocking[0];
    if (first) {
      throw new AppError('REVIEW_SUBMIT_BLOCKED', { reason: first.code, ...(first.params ?? {}) } as never);
    }
    return {};
  },

  /** D3: posts through the single expense posting path at the version just locked; the number is allocated there. */
  async onApproved(ctx, documentId) {
    const header = await loadHeader(ctx, documentId, true);
    await core.post(ctx, documentId, { expectedVersion: header.version });
    const posted = await loadHeader(ctx, documentId, false);
    const [voucher] = posted.voucherId ? await accountingService.getVoucherRefs(ctx.client, ctx.companyId, [posted.voucherId]) : [];
    return {
      ...(posted.voucherId ? { voucherId: posted.voucherId } : {}),
      ...(voucher?.number ? { voucherNumber: voucher.number } : {}),
      ...(posted.number ? { documentNumber: posted.number } : {}),
    };
  },

  async onDiscarded(ctx, documentId) {
    const header = await loadHeader(ctx, documentId, true);
    await core.discardDraft(ctx, documentId, header.version);
    return 'discarded';
  },
};

registerReviewAdapter(expenseReviewAdapter);
