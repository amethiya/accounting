import {
  EXPORT_ROW_LIMIT,
  type BalanceConfirmationQuery,
  type BalanceConfirmationResponse,
  type OutstandingPartyResponse,
  type OutstandingSide,
  type PartyStatementOpenItems,
  type PartyStatementQuery,
  type PartyStatementResponse,
  type PartyStatementRow,
  type ReportKey,
  type ReportMeta,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import * as outstandingService from './reports.outstanding.service.js';
import * as repository from './reports.repository.js';
import type { ReportCtx } from './reports.types.js';
import { AppError } from '../../common/errors.js';
import * as accountingReports from '../accounting/accounting.reports.service.js';
import * as mastersService from '../masters/masters.service.js';

/**
 * T-1711 - the party statement: the party's control-ledger statement (T-0802) plus, optionally, the documents
 * still open at the end date (T-1710 `openItemsAsOf`, the same figures as the receivables/payables reports).
 * Nothing is computed here that the owning services do not already compute; this file only composes them.
 * The balance confirmation letter (Q-RPT-04 A) is the same data under another heading.
 */
const ZERO = new Decimal(0);
const SIDES_OF: Record<'customer' | 'supplier' | 'both', OutstandingSide[]> = {
  customer: ['receivable'],
  supplier: ['payable'],
  both: ['receivable', 'payable'],
};

const acct = (ctx: ReportCtx) => ({ client: ctx.client, companyId: ctx.companyId, actor: ctx.actor });

function addressOf(p: { addressLine1: string | null; addressLine2: string | null; city: string | null; pincode: string | null }): string | null {
  const parts = [p.addressLine1, p.addressLine2, [p.city, p.pincode].filter(Boolean).join(' ')].filter((x): x is string => Boolean(x));
  return parts.length > 0 ? parts.join(', ') : null;
}

function meta(key: ReportKey, from: string, to: string, asOf: string | undefined): ReportMeta {
  return { key, generatedAt: new Date().toISOString(), ...(asOf ? { asOf } : {}), range: { from, to }, currency: 'INR', warnings: [] };
}

async function openItemsFor(
  ctx: ReportCtx,
  partyId: string,
  partyType: 'customer' | 'supplier' | 'both',
  asOf: string,
): Promise<PartyStatementOpenItems[]> {
  const out: PartyStatementOpenItems[] = [];
  for (const side of SIDES_OF[partyType]) {
    const items = await outstandingService.openItemsAsOf(ctx, { side, asOf, partyIds: [partyId] });
    const rows = items
      .map((i) => outstandingService.billRowOf(i, asOf, 'due_date'))
      .sort(
        (a, b) =>
          (a.dueDate ?? a.date).localeCompare(b.dueDate ?? b.date) || (a.number ?? '').localeCompare(b.number ?? '') || a.targetId.localeCompare(b.targetId),
      );
    // The party-wise row of T-1710 carries the bucket totals and the on-account amount (D5): reuse it, never re-derive it.
    const party = (await outstandingService.outstanding(ctx, side, {
      asOf,
      view: 'party',
      basis: 'due_date',
      partyId,
      overdueOnly: false,
      page: 1,
      pageSize: 1,
    })) as OutstandingPartyResponse;
    const row = party.data.find((r) => r.partyId === partyId);
    out.push({
      side,
      items: rows,
      onAccount: row?.onAccount ?? ZERO.toFixed(2),
      notDue: row?.notDue ?? ZERO.toFixed(2),
      buckets: row?.buckets ?? { d0_30: '0.00', d31_60: '0.00', d61_90: '0.00', d90_plus: '0.00' },
      openTotal: row?.openTotal ?? ZERO.toFixed(2),
      netOutstanding: row?.netOutstanding ?? ZERO.toFixed(2),
    });
  }
  return out;
}

/** `GET /reports/party-statement` (D1-D3). */
export async function partyStatement(
  ctx: ReportCtx,
  q: PartyStatementQuery,
  opts: { key?: ReportKey; withOpenItems?: boolean } = {},
): Promise<PartyStatementResponse> {
  const party = await mastersService.getParty(ctx.client, ctx.companyId, q.partyId);
  if (!party.ledgerId) {
    throw new AppError('REPORTS_PARAMS_INVALID', undefined, { fieldIssues: { partyId: [{ code: 'OPTION_INVALID' }] } });
  }
  const ledger = await accountingReports.ledgerStatement(acct(ctx), party.ledgerId, {
    dateFrom: q.dateFrom,
    dateTo: q.dateTo,
    page: q.page,
    pageSize: q.pageSize,
  });

  const data: PartyStatementRow[] = ledger.data.map((r) => ({
    voucherId: r.voucherId,
    date: r.date,
    type: r.type,
    number: r.number,
    document: null, // D2: no owning module offers a by-voucher lookup yet; the voucher number is shown.
    particulars:
      r.counterLedgers.map((c) => c.name).join(', ') +
      (r.counterLedgerCount > r.counterLedgers.length ? ` (+${r.counterLedgerCount - r.counterLedgers.length})` : ''),
    narration: r.narration,
    debit: r.debit,
    credit: r.credit,
    balance: r.balance,
  }));

  const withOpen = opts.withOpenItems ?? q.includeOpenItems;
  let asOf: string | undefined;
  let openItems: PartyStatementOpenItems[] | null = null;
  if (withOpen) {
    // The open-items cut-off is the end date, but never a future date (T-1710 refuses those).
    const today = await repository.today(ctx.client);
    asOf = q.dateTo > today ? today : q.dateTo;
    openItems = await openItemsFor(ctx, party.id, party.partyType, asOf);
  }

  return {
    meta: meta(opts.key ?? 'party_statement', q.dateFrom, q.dateTo, asOf),
    party: {
      id: party.id,
      name: party.name,
      gstin: party.gstin,
      partyType: party.partyType,
      billingAddress: addressOf(party),
      ledgerId: party.ledgerId,
    },
    opening: ledger.opening,
    data,
    totals: ledger.totals,
    closing: ledger.closing,
    pageOpening: ledger.pageOpening,
    openItems,
    page: ledger.page,
    pageSize: ledger.pageSize,
    total: ledger.total,
    totalPages: ledger.totalPages,
  };
}

/** `GET /reports/balance-confirmation` (Q-RPT-04 A): the balance as on the end date and the ledger extract. */
export async function balanceConfirmation(ctx: ReportCtx, q: BalanceConfirmationQuery): Promise<BalanceConfirmationResponse> {
  const statement = await partyStatement(
    ctx,
    { ...q, includeOpenItems: false, page: 1, pageSize: EXPORT_ROW_LIMIT + 1 },
    { key: 'balance_confirmation', withOpenItems: false },
  );
  if (statement.total > EXPORT_ROW_LIMIT) throw new AppError('REPORTS_EXPORT_TOO_LARGE', { rows: statement.total, limit: EXPORT_ROW_LIMIT });
  return { meta: statement.meta, party: statement.party, balance: statement.closing, statement };
}
