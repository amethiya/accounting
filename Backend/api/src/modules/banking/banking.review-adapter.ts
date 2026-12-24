import type { BankingDocType, ReviewSnapshot } from '@books/shared';
import { Decimal } from 'decimal.js';

import * as repo from './banking.documents.repository.js';
import * as core from './banking.documents.service.js';
import { getSettlements } from './banking.settlement.service.js';
import { AppError } from '../../common/errors.js';
import * as accountingService from '../accounting/accounting.service.js';
import * as mastersService from '../masters/masters.service.js';
import { getReviewHead, registerReviewAdapter, type ReviewAdapter, type ReviewCtx } from '../review/review.service.js';

/**
 * T-1605 D1-D4: the review adapters for receipts, payments and contra entries (types `receipt`, `payment`, `contra`,
 * numbered on approval, Q-BNK-02 A). The document is the banking document itself (`documentId` = its id,
 * `documentVersion` = its `version`). Approval posts through T-1603's single `post` path inside the engine's
 * transaction; the direct-post gate lives in the controllers, so the engine path never meets it.
 *
 * D6: the receipt adapter carries `ownerKeys` (a Sales User's own origin-`sales` receipts, Q-BNK-13). D2: a
 * post-dated cheque may be submitted early (Q-BNK-05); the `date >= cheque date` rule is enforced from the moment the
 * item is `submitted` (the reviewer's view and approval), never while it is still the author's draft.
 */

type SnapshotField = ReviewSnapshot['fields'][number];

const L = 'review.banking';
const yesNo = (b: boolean): string => (b ? 'yes' : 'no');
const params = (p: unknown) => (p ? { params: p as Record<string, string | number> } : {});
const toReason = (i: { code: string; params?: Record<string, string | number> | undefined }) => ({ reason: i.code as never, ...params(i.params) });

/** T-4206 D2: the save-mode allocation warnings the review item surfaces to the approver. */
const SAVE_MODE_WARNINGS: ReadonlySet<string> = new Set(['BANKING_ALLOCATION_PENDING_ELSEWHERE', 'BANKING_ALLOCATION_EXCEEDS_BALANCE']);

async function loadHeader(ctx: ReviewCtx, id: string, docType: BankingDocType, lock: boolean): Promise<repo.HeaderRow> {
  const header = await repo.findHeader(ctx.client, ctx.companyId, id, lock);
  if (!header || header.docType !== docType) throw new AppError('REVIEW_DOCUMENT_NOT_FOUND');
  return header;
}

/** The balance each allocated invoice, bill or expense has now, keyed `<targetType>:<targetId>`. */
async function balancesOf(ctx: ReviewCtx, live: repo.AllocationRow[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const targetType of ['sales_invoice', 'purchase_bill', 'expense'] as const) {
    const ids = [...new Set(live.filter((a) => a.targetType === targetType).map((a) => a.targetId))];
    if (ids.length === 0) continue;
    for (const s of await getSettlements(ctx, targetType, ids)) out.set(`${targetType}:${s.targetId}`, s.balance);
  }
  return out;
}

function snapshotOf(
  h: repo.HeaderRow,
  live: repo.AllocationRow[],
  names: Map<string, string>,
  balances: Map<string, string>,
  contra: boolean,
): ReviewSnapshot {
  const text = (key: string, value: string | null): SnapshotField => ({ key, labelKey: `${L}.field.${key}`, kind: 'text', value, display: null });
  const counterpartyId = (h.counterpartyKind === 'party' ? h.partyId : h.counterpartyLedgerId) ?? null;
  const advance = h.docType === 'receipt' && h.counterpartyKind === 'party' && new Decimal(h.onAccountAmount).gt(0);
  const fields: SnapshotField[] = [
    { key: 'docType', labelKey: `${L}.field.docType`, kind: 'enum', value: h.docType, display: null },
    { key: 'date', labelKey: `${L}.field.date`, kind: 'date', value: h.date, display: null },
    { key: 'cashBankLedger', labelKey: `${L}.field.${contra ? 'contraFrom' : 'cashBankLedger'}`, kind: 'ref', value: h.cashBankLedgerId, display: names.get(h.cashBankLedgerId) ?? null },
    ...(contra
      ? [{ key: 'contraTo', labelKey: `${L}.field.contraTo`, kind: 'ref', value: h.contraToLedgerId, display: h.contraToLedgerId ? (names.get(h.contraToLedgerId) ?? null) : null } as SnapshotField]
      : [{ key: 'counterparty', labelKey: `${L}.field.counterparty`, kind: 'ref', value: counterpartyId, display: h.counterpartyName } as SnapshotField]),
    { key: 'amount', labelKey: `${L}.field.amount`, kind: 'money', value: h.amount, display: null },
    { key: 'instrument', labelKey: `${L}.field.instrument`, kind: 'enum', value: h.instrument, display: null },
    text('instrumentReference', h.instrumentReference),
    text('chequeNumber', h.chequeNumber),
    { key: 'chequeDate', labelKey: `${L}.field.chequeDate`, kind: 'date', value: h.chequeDate, display: null },
    text('chequeBank', h.chequeBank),
    text('reference', h.reference),
    text('narration', h.narration),
    ...(contra
      ? []
      : [
          { key: 'onAccount', labelKey: `${L}.field.onAccount`, kind: 'money', value: h.onAccountAmount, display: null } as SnapshotField,
          { key: 'advanceNoGst', labelKey: `${L}.field.advanceNoGst`, kind: 'enum', value: yesNo(advance), display: null } as SnapshotField,
        ]),
  ];
  return {
    schemaVersion: 1,
    fields,
    tables: contra
      ? []
      : [
          {
            key: 'allocations',
            labelKey: `${L}.table.allocations`,
            columns: [
              { key: 'document', labelKey: `${L}.column.document`, kind: 'text' },
              { key: 'date', labelKey: `${L}.column.date`, kind: 'date' },
              { key: 'effect', labelKey: `${L}.column.effect`, kind: 'enum' },
              { key: 'balanceBefore', labelKey: `${L}.column.balanceBefore`, kind: 'money' },
              { key: 'amount', labelKey: `${L}.column.amount`, kind: 'money' },
            ],
            rows: live.map((a) => ({
              key: `${a.targetType}:${a.targetId}`,
              cells: {
                document: { value: a.targetNumber, display: null },
                date: { value: a.targetDate, display: null },
                effect: { value: a.effect, display: null },
                balanceBefore: { value: balances.get(`${a.targetType}:${a.targetId}`) ?? null, display: null },
                amount: { value: a.amount, display: null },
              },
            })),
          },
        ],
    totals: contra
      ? []
      : [
          { key: 'allocated', labelKey: `${L}.total.allocated`, value: h.allocatedTotal },
          { key: 'onAccount', labelKey: `${L}.total.onAccount`, value: h.onAccountAmount },
        ],
  };
}

const instrumentWords = (h: repo.HeaderRow): string => {
  const ref = h.chequeNumber ?? h.instrumentReference;
  return `${h.instrument.replace('_', ' ')}${ref ? ` ${ref}` : ''}`;
};

/** D4: "<instrument> <reference>" plus "-> INV-..., +n" when allocated, at most 200 characters. */
function describe(h: repo.HeaderRow, live: repo.AllocationRow[]): string {
  const base = instrumentWords(h);
  const first = live[0];
  const text = first ? `${base} -> ${first.targetNumber}${live.length > 1 ? `, +${live.length - 1}` : ''}` : base;
  return text.slice(0, 200);
}

/**
 * D2: the post-dating rule is relaxed while the document is the author's (no item, `draft` or `returned`), so a
 * post-dated cheque can be submitted; it is enforced once the item is `submitted`, which is when it is approved.
 */
async function validatePost(ctx: ReviewCtx, documentId: string, docType: BankingDocType) {
  const issues = await core.validate(ctx, documentId, 'post');
  const head = await getReviewHead(ctx.client, ctx.companyId, docType, documentId);
  if (head && head.state === 'submitted') return issues;
  return { ...issues, blocking: issues.blocking.filter((b) => b.code !== 'BANKING_CHEQUE_POST_DATED') };
}

/** D6: a Sales User's own receipt (origin `sales`, created by the caller). A missing or foreign document is false. */
async function appliesToOwnSalesReceipt(ctx: ReviewCtx, documentId: string): Promise<boolean> {
  const header = await repo.findHeader(ctx.client, ctx.companyId, documentId, false);
  return !!header && header.docType === 'receipt' && header.origin === 'sales' && header.createdBy === ctx.actor.userId;
}

export function bankingReviewAdapterFor(docType: BankingDocType): ReviewAdapter {
  const contra = docType === 'contra';
  return {
    type: docType,
    module: 'banking',
    numbering: 'on_approve',
    ...(docType === 'receipt'
      ? { ownerKeys: { create: 'sales.create' as const, edit: 'sales.edit' as const, view: 'sales.view' as const, applies: appliesToOwnSalesReceipt } }
      : {}),

    async load(ctx, documentId, opts) {
      const header = await loadHeader(ctx, documentId, docType, opts.lock);
      const live = contra ? [] : await repo.listLiveAllocations(ctx.client, ctx.companyId, documentId);
      const ledgerIds = [header.cashBankLedgerId, ...(header.contraToLedgerId ? [header.contraToLedgerId] : [])];
      const names = new Map((await mastersService.listReportLedgers(ctx.client, ctx.companyId, ledgerIds)).map((l) => [l.id, l.name]));
      const balances = await balancesOf(ctx, live);
      const counterpartyName = contra ? (header.contraToLedgerId ? (names.get(header.contraToLedgerId) ?? null) : null) : header.counterpartyName;
      return {
        status: header.status === 'draft' ? 'editable' : 'final',
        version: header.version,
        authorId: header.createdBy,
        snapshot: snapshotOf(header, live, names, balances, contra),
        summary: {
          description: describe(header, live),
          counterpartyName: counterpartyName ? counterpartyName.slice(0, 200) : null,
          documentDate: header.date,
          amount: header.amount,
          documentNumber: header.number,
        },
      };
    },

    /**
     * The post-mode validation, mapped; warnings 1:1, so bulk approve skips a receipt with an advance (Q-REV-09 A).
     * The engine runs this at submit and at approve. An unallocated amount on a party document is a warning
     * (advance flag, Q-ACC-06 A / Q-BNK-04 B), never a blocking issue.
     */
    async validate(ctx, documentId) {
      await loadHeader(ctx, documentId, docType, false);
      const issues = await validatePost(ctx, documentId, docType);
      // T-4206 D2: save-mode warnings first (another pending item claims the invoice, or the line exceeds the balance);
      // an issue that is also blocking in post mode is reported once, as blocking.
      const saveIssues = contra ? { warnings: [] } : await core.validate(ctx, documentId, 'draft');
      const saveWarnings = saveIssues.warnings.filter((w) => SAVE_MODE_WARNINGS.has(w.code));
      const issueKey = (i: { code: string; params?: unknown }): string => `${i.code}:${JSON.stringify(i.params ?? null)}`;
      const blockingKeys = new Set(issues.blocking.map((b) => b.code));
      const seen = new Set(issues.warnings.map(issueKey));
      const extra = saveWarnings.filter((w) => !blockingKeys.has(w.code) && !seen.has(issueKey(w)));
      return {
        blocking: issues.blocking.map(toReason),
        warnings: [...issues.warnings, ...extra].map((w) => ({ code: w.code, ...params(w.params) })),
      };
    },

    /** No write, no number: the voucher is previewed as it will post. */
    async toVoucher(ctx, documentId) {
      return core.buildVoucherPreview(ctx, await loadHeader(ctx, documentId, docType, false));
    },

    /** D2: a blocking issue refuses the submit with its reason wrapped (the engine's own check already ran `validate`). */
    async onSubmitted(ctx, documentId) {
      await loadHeader(ctx, documentId, docType, false);
      const issues = await validatePost(ctx, documentId, docType);
      const first = issues.blocking[0];
      if (first) throw new AppError('REVIEW_SUBMIT_BLOCKED', { reason: first.code, ...(first.params ?? {}) } as never);
      return {};
    },

    /** D2: posts through the single banking posting path at the version just locked; the number is allocated there. */
    async onApproved(ctx, documentId) {
      const header = await loadHeader(ctx, documentId, docType, true);
      await core.post(ctx, docType, documentId, { expectedVersion: header.version });
      const posted = await loadHeader(ctx, documentId, docType, false);
      const [voucher] = posted.voucherId ? await accountingService.getVoucherRefs(ctx.client, ctx.companyId, [posted.voucherId]) : [];
      return {
        ...(posted.voucherId ? { voucherId: posted.voucherId } : {}),
        ...(voucher?.number ? { voucherNumber: voucher.number } : {}),
        ...(posted.number ? { documentNumber: posted.number } : {}),
      };
    },

    async onDiscarded(ctx, documentId) {
      const header = await loadHeader(ctx, documentId, docType, true);
      await core.discardDraft(ctx, docType, documentId, header.version);
      return 'discarded';
    },
  };
}

const ADAPTERS = {
  receipt: bankingReviewAdapterFor('receipt'),
  payment: bankingReviewAdapterFor('payment'),
  contra: bankingReviewAdapterFor('contra'),
} as const;

export const bankingReviewAdapter = (docType: BankingDocType): ReviewAdapter => ADAPTERS[docType];

/** D1: `registerBankingReviewType(docType)`. */
export function registerBankingReviewType(docType: BankingDocType): void {
  registerReviewAdapter(ADAPTERS[docType]);
}

registerBankingReviewType('receipt');
registerBankingReviewType('payment');
registerBankingReviewType('contra');
