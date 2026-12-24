import type {
  BankingDefaultsView,
  BankingDocumentDetail,
  BankingIssue,
  CreateSalesReceiptBody,
  Paginated,
  BankingDocumentSummary,
  SalesOpenInvoicesResponse,
  SalesReceiptDefaultsView,
  SalesReceiptListQuery,
  SalesReceiptRuleReason,
  UpdateSalesReceiptBody,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import * as repo from './banking.documents.repository.js';
import * as core from './banking.documents.service.js';
import * as bankingReview from './banking.review.js';
import { getOpenItems } from './banking.settlement.service.js';
import type { BankingCtx } from './banking.types.js';
import { AppError } from '../../common/errors.js';
import * as mastersService from '../masters/masters.service.js';

/**
 * T-1603 D11 (Q-ROLE-10 A, Q-BNK-13 A): the Sales User's receipt against a customer's invoices. The same banking
 * service does the work with `origin: 'sales'`; this file adds the sales-only rules and the own-documents boundary.
 * These functions never post. Runs in the caller's transaction through `ctx.client`.
 */

const rule = (reason: SalesReceiptRuleReason) => new AppError('BANKING_SALES_RECEIPT_RULES', { reason });

async function customerOf(ctx: BankingCtx, partyId: string) {
  let party;
  try {
    party = await mastersService.getParty(ctx.client, ctx.companyId, partyId);
  } catch (err) {
    if (err instanceof AppError && err.reason === 'MASTERS_PARTY_NOT_FOUND') throw new AppError('BANKING_PARTY_INVALID');
    throw err;
  }
  if (party.partyType === 'supplier') throw rule('not_customer');
  return party;
}

/** The sales-only rules: a customer party (not a ledger), allocations to sales invoices only, fully allocated (no advances). */
export async function assertSalesReceiptRules(ctx: BankingCtx, body: CreateSalesReceiptBody | Omit<UpdateSalesReceiptBody, 'expectedVersion'>): Promise<void> {
  if (body.counterparty.kind !== 'party') throw rule('ledger_counterparty');
  await customerOf(ctx, body.counterparty.partyId);
  const allocations = body.allocations ?? [];
  if (allocations.some((a) => a.targetType !== 'sales_invoice')) throw rule('not_invoice');
  const total = allocations.reduce((sum, a) => sum.plus(a.amount), new Decimal(0));
  if (!total.equals(new Decimal(body.amount))) throw rule('not_fully_allocated');
}

/** Own documents only: a receipt this user created with origin `sales`. Anything else is not found (never 403). */
async function loadOwn(ctx: BankingCtx, id: string): Promise<repo.HeaderRow> {
  const header = await repo.findHeader(ctx.client, ctx.companyId, id);
  if (!header || header.docType !== 'receipt' || header.origin !== 'sales' || header.createdBy !== ctx.actor.userId) throw new AppError('BANKING_DOCUMENT_NOT_FOUND');
  return header;
}

/** #10: cash and bank ledgers and the default receipt ledger (the banking defaults, trimmed to what the form needs). */
export async function getDefaults(ctx: BankingCtx): Promise<SalesReceiptDefaultsView> {
  const full: BankingDefaultsView = await core.getDefaults(ctx);
  return { cashBankLedgers: full.cashBankLedgers, defaultReceiptLedger: full.defaultReceiptLedger };
}

/** #11: the customer's sales invoices with a balance above zero, oldest due first. */
export async function getOpenInvoices(ctx: BankingCtx, partyId: string): Promise<SalesOpenInvoicesResponse> {
  const party = await customerOf(ctx, partyId);
  const open = await getOpenItems(ctx, { partyId: party.id, direction: 'receipt' });
  return {
    party: open.party,
    items: open.items.filter((i) => i.targetType === 'sales_invoice' && new Decimal(i.balance).gt(0)),
  };
}

/** #12: the caller's own sales receipts. */
export async function list(ctx: BankingCtx, query: SalesReceiptListQuery): Promise<Paginated<BankingDocumentSummary>> {
  return core.list(ctx, 'receipt', { ...query, sort: 'date', order: 'desc' }, { createdBy: ctx.actor.userId, origin: 'sales' });
}

export async function getDetail(ctx: BankingCtx, id: string): Promise<BankingDocumentDetail> {
  await loadOwn(ctx, id);
  return core.getDetail(ctx, id, 'receipt');
}

/** #13: a draft with `origin: 'sales'`. A replay of the idempotency key returns the earlier document. */
export async function create(
  ctx: BankingCtx,
  body: CreateSalesReceiptBody,
  idempotency: { key: string; hash: string } | undefined,
): Promise<{ document: BankingDocumentDetail; warnings: BankingIssue[]; replayed: boolean }> {
  await assertSalesReceiptRules(ctx, body);
  const created = await core.createDraft(ctx, 'receipt', body, { origin: 'sales', idempotency });
  const document = await core.getDetail(ctx, created.id, 'receipt');
  return { document, warnings: document.issues.warnings, replayed: created.replayed };
}

/** #14: replaces the caller's own draft at the version they saw (through the review composition, T-1605 D5). */
export async function update(ctx: BankingCtx, id: string, body: UpdateSalesReceiptBody): Promise<{ document: BankingDocumentDetail; warnings: BankingIssue[] }> {
  await loadOwn(ctx, id);
  const { expectedVersion, ...rest } = body;
  await assertSalesReceiptRules(ctx, rest);
  await bankingReview.editDraft(ctx, 'receipt', id, () => core.updateDraft(ctx, 'receipt', id, rest, expectedVersion));
  const document = await core.getDetail(ctx, id, 'receipt');
  return { document, warnings: document.issues.warnings };
}

/** #14: discards the caller's own draft. */
export async function discard(ctx: BankingCtx, id: string, expectedVersion: number): Promise<BankingDocumentDetail> {
  await loadOwn(ctx, id);
  await bankingReview.assertNotUnderReview(ctx, 'receipt', id);
  await core.discardDraft(ctx, 'receipt', id, expectedVersion);
  return core.getDetail(ctx, id, 'receipt');
}
