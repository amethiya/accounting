import {
  EXPORT_ROW_LIMIT,
  type AllocationTargetType,
  type LateInterestQuery,
  type LateInterestResponse,
  type LateInterestRow,
  type LateInterestTermBody,
  type LateInterestTermList,
  type SettlementBase,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import { latePeriods } from './late-interest.compute.js';
import * as repo from './late-interest.repository.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { assertRecordVersion, auditModule, fieldError, found, insertRow, lockOn, updateRow, type ModuleCtx } from '../../common/module-kit.js';
import * as settlement from '../banking/banking.settlement.service.js';
import * as expensesReports from '../expenses/expenses.reports.service.js';
import * as mastersService from '../masters/masters.service.js';
import { todayIst } from '../notifications/notifications.dates.js';
import * as purchaseReports from '../purchase/purchase.reports.service.js';
import * as salesReports from '../sales/sales.reports.service.js';

/**
 * T-6703: interest on bills paid late. The company types in its rates; the report counts the days each bill stayed unpaid
 * after its due date. It never posts: interest is only owed once the company sends a bill for it.
 */
type Reader = Pick<ModuleCtx, 'client' | 'companyId'>;

export async function listTerms(ctx: Reader): Promise<LateInterestTermList> {
  const rows = await repo.listTerms(ctx);
  const ids = rows.flatMap((r) => (r.partyId ? [r.partyId] : []));
  const names = new Map(ids.length === 0 ? [] : (await mastersService.listPartiesForReports(ctx.client, ctx.companyId, { ids })).map((p) => [p.id, p.name]));
  return { items: rows.map((r) => ({ ...r, partyName: r.partyId ? (names.get(r.partyId) ?? '') : null })) };
}

export async function saveTerm(ctx: ModuleCtx, body: LateInterestTermBody): Promise<LateInterestTermList> {
  await lockOn(ctx, 'late-interest-terms');
  if (body.partyId) {
    const party = await mastersService.getParty(ctx.client, ctx.companyId, body.partyId);
    const fits = party.partyType === 'both' || party.partyType === (body.side === 'receivable' ? 'customer' : 'supplier');
    if (!fits) throw fieldError('partyId', 'OPTION_INVALID');
  }
  const current = (await repo.listTerms(ctx, body.side)).find((r) => r.partyId === body.partyId);
  assertRecordVersion(current?.version ?? 0, body.version);
  const values = { annual_rate: body.annualRate, free_days: body.freeDays, updated_by: ctx.actor.userId };
  const id = current?.id ?? (await insertRow(ctx, 'late_interest_terms', { side: body.side, party_id: body.partyId, ...values, created_by: ctx.actor.userId }));
  if (current) await updateRow(ctx, 'late_interest_terms', id, values);
  await auditModule(ctx, AUDIT_ACTIONS.LATE_INTEREST_TERM_SAVED, 'late_interest_term', id, { side: body.side, partyId: body.partyId, annualRate: body.annualRate, freeDays: body.freeDays });
  return listTerms(ctx);
}

export async function removeTerm(ctx: ModuleCtx, id: string, version: number): Promise<LateInterestTermList> {
  await lockOn(ctx, 'late-interest-terms');
  const row = found((await repo.listTerms(ctx)).find((r) => r.id === id));
  assertRecordVersion(row.version, version);
  await updateRow(ctx, 'late_interest_terms', id, { removed_at: new Date(), updated_by: ctx.actor.userId });
  await auditModule(ctx, AUDIT_ACTIONS.LATE_INTEREST_TERM_REMOVED, 'late_interest_term', id, { side: row.side, partyId: row.partyId });
  return listTerms(ctx);
}

// ---------------------------------------------------------------- the report

interface Bills {
  targetType: AllocationTargetType;
  bases: SettlementBase[];
  notes: { targetId: string; date: string; amount: string }[];
}

async function billsOf(ctx: Reader & Pick<ModuleCtx, 'actor'>, side: LateInterestQuery['side'], asOf: string, partyIds: string[] | undefined): Promise<Bills[]> {
  if (side === 'receivable') {
    return [{ targetType: 'sales_invoice', bases: await salesReports.listInvoicesForAgeing(ctx, { asOf, partyIds }), notes: await salesReports.creditNoteEvents(ctx, asOf) }];
  }
  return [
    { targetType: 'purchase_bill', bases: await purchaseReports.listBillsForAgeing(ctx, { asOf, partyIds }), notes: await purchaseReports.debitNoteEvents(ctx, asOf) },
    { targetType: 'expense', bases: await expensesReports.listPayablesForAgeing(ctx, { asOf, partyIds }), notes: [] },
  ];
}

const sum = (rows: { interest: string }[]): string => rows.reduce((s, r) => s.plus(r.interest), new Decimal(0)).toFixed(2);

export async function lateInterest(ctx: Reader & Pick<ModuleCtx, 'actor'>, query: LateInterestQuery): Promise<LateInterestResponse> {
  salesReports.assertRegisterRange(query.dateFrom, query.dateTo);
  const terms = await repo.listTerms(ctx, query.side);
  const everyone = terms.find((r) => r.partyId === null);
  const own = new Map(terms.filter((r) => r.partyId !== null).map((r) => [r.partyId!, r]));
  // A day still to come cannot be late yet.
  const today = todayIst();
  const until = query.dateTo > today ? today : query.dateTo;

  const rows: LateInterestRow[] = [];
  if (terms.length > 0 && query.dateFrom <= until) {
    for (const { targetType, bases, notes } of await billsOf(ctx, query.side, until, query.partyId ? [query.partyId] : undefined)) {
      const changes = new Map<string, { date: string; amount: string }[]>();
      for (const e of [...notes, ...(await settlement.allocationEvents(ctx, { targetType, asOf: until }))]) {
        const list = changes.get(e.targetId);
        if (list) list.push(e);
        else changes.set(e.targetId, [e]);
      }
      for (const b of bases) {
        const term = own.get(b.partyId) ?? everyone;
        if (!term || new Decimal(term.annualRate).isZero()) continue;
        const dueDate = b.dueDate ?? b.date;
        const of = changes.get(b.id) ?? [];
        const periods = latePeriods({ amount: b.partyAmount, dueDate, freeDays: term.freeDays, annualRate: term.annualRate, changes: of }, query.dateFrom, until);
        if (periods.length === 0) continue;
        rows.push({
          targetType,
          targetId: b.id,
          number: b.number,
          date: b.date,
          dueDate,
          partyId: b.partyId,
          partyName: b.partyName,
          billAmount: b.partyAmount,
          unpaid: of.reduce((left, c) => left.minus(c.amount), new Decimal(b.partyAmount)).toFixed(2),
          annualRate: term.annualRate,
          freeDays: term.freeDays,
          days: periods.reduce((n, p) => n + p.days, 0),
          interest: sum(periods),
          periods,
        });
      }
    }
  }
  if (rows.length > EXPORT_ROW_LIMIT) throw new AppError('REPORTS_EXPORT_TOO_LARGE', { rows: rows.length, limit: EXPORT_ROW_LIMIT });
  rows.sort((a, b) => a.partyName.localeCompare(b.partyName, 'en', { sensitivity: 'base' }) || a.partyId.localeCompare(b.partyId) || a.dueDate.localeCompare(b.dueDate) || a.targetId.localeCompare(b.targetId));

  const parties = new Map<string, LateInterestRow[]>();
  for (const r of rows) parties.set(r.partyId, [...(parties.get(r.partyId) ?? []), r]);
  return {
    meta: { key: 'late_payment_interest', generatedAt: new Date().toISOString(), range: { from: query.dateFrom, to: query.dateTo }, currency: 'INR', warnings: [] },
    side: query.side,
    dateFrom: query.dateFrom,
    dateTo: query.dateTo,
    ratesSet: terms.length > 0,
    rows,
    parties: [...parties.values()].map((of) => ({ partyId: of[0]!.partyId, partyName: of[0]!.partyName, bills: of.length, interest: sum(of) })),
    totals: { bills: rows.length, interest: sum(rows) },
  };
}
