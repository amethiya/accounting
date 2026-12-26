import {
  applyTdsLimit,
  tdsDepositDueDate,
  tdsLateInterest,
  tdsNoPanRate,
  tdsPayeeClassOf,
  tdsQuarterRange,
  tdsReturnDueDate,
  tdsTaxOn,
  tdsYearRange,
  TDS_FORM,
  TDS_KINDS,
  tdsQuarterOf,
  tdsTaxYearOf,
  type TdsDepositView,
  type TdsDocumentType,
  type TdsDueView,
  type TdsEntryView,
  type TdsKind,
  type TdsLimitDocument,
  type TdsOwed,
  type TdsPartyRow,
  type TdsPendingResponse,
  type TdsPeriodQuery,
  type TdsRateReason,
  type TdsSection,
  type TdsSummaryView,
  type TdsYearQuery,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import * as repo from './tds.repository.js';
import type { TdsCtx } from './tds.types.js';
import * as accountingService from '../accounting/accounting.service.js';
import * as journal from '../banking/banking.journal.service.js';
import * as onAccount from '../banking/banking.on-account.service.js';
import * as expensesTds from '../expenses/expenses.tds.service.js';
import { todayIst } from '../gst/gst.rules.service.js';
import * as masters from '../masters/masters.service.js';
import * as purchaseTds from '../purchase/purchase.tds.service.js';
import * as salesTds from '../sales/sales.tds.service.js';

/**
 * T-4901 (M13) - the read side: what tax is still to be recorded, what is recorded, what is paid. An entry's state is
 * read off its voucher every time, so approving, voiding or discarding the voucher anywhere is reflected here at once.
 */

const ZERO = new Decimal(0);
const money = (v: Decimal.Value): string => new Decimal(v).toFixed(2);
const sum = (values: readonly string[]): string => money(values.reduce((a, v) => a.plus(v), ZERO));

// ---------------------------------------------------------------- documents

export interface TdsDocument {
  sourceType: TdsDocumentType;
  id: string;
  number: string | null;
  date: string;
  partyId: string;
  amount: string;
}

const OWNERS = {
  purchase_bill: purchaseTds.listTdsDocuments,
  expense: expensesTds.listTdsDocuments,
  sales_invoice: salesTds.listTdsDocuments,
} as const;

const TYPES_OF: Record<TdsKind, readonly TdsDocumentType[]> = { tds: ['purchase_bill', 'expense'], tcs: ['sales_invoice'] };

export const isDocumentOf = (kind: TdsKind, type: string): type is TdsDocumentType => (TYPES_OF[kind] as readonly string[]).includes(type);

export async function findDocument(ctx: TdsCtx, sourceType: TdsDocumentType, id: string): Promise<TdsDocument | null> {
  const [d] = await OWNERS[sourceType](ctx.client, ctx.companyId, { id });
  return d ? { sourceType, ...d } : null;
}

async function listDocuments(ctx: TdsCtx, kind: TdsKind, taxYear: number): Promise<TdsDocument[]> {
  const out: TdsDocument[] = [];
  for (const sourceType of TYPES_OF[kind]) {
    for (const d of await OWNERS[sourceType](ctx.client, ctx.companyId, tdsYearRange(taxYear))) out.push({ sourceType, ...d });
  }
  return out.filter((d) => new Decimal(d.amount).gt(0));
}

const keyOf = (type: string, id: string): string => `${type}:${id}`;

// ---------------------------------------------------------------- states

export interface LoadedEntry extends repo.EntryRow {
  view: TdsEntryView;
  voucherStatus: 'draft' | 'posted' | 'voided' | 'discarded';
  voucherVersion: number;
}

export interface LoadedDeposit extends repo.DepositRow {
  state: TdsDepositView['state'];
  voucherNumber: string | null;
  voucherVersion: number;
}

const DEPOSIT_STATE = { draft: 'draft', posted: 'paid', voided: 'cancelled', discarded: 'cancelled' } as const;

export async function loadDeposits(ctx: TdsCtx, rows: repo.DepositRow[]): Promise<LoadedDeposit[]> {
  const refs = new Map((await accountingService.getVoucherRefs(ctx.client, ctx.companyId, rows.map((r) => r.voucherId))).map((r) => [r.id, r]));
  return rows.map((r) => {
    const v = refs.get(r.voucherId)!;
    return { ...r, state: DEPOSIT_STATE[v.status], voucherNumber: v.number, voucherVersion: v.version };
  });
}

export async function loadEntries(ctx: TdsCtx, rows: repo.EntryRow[]): Promise<LoadedEntry[]> {
  const refs = new Map((await accountingService.getVoucherRefs(ctx.client, ctx.companyId, rows.map((r) => r.voucherId))).map((r) => [r.id, r]));
  const depositIds = [...new Set(rows.flatMap((r) => r.depositIds))];
  const deposits = depositIds.length > 0 ? await loadDeposits(ctx, await repo.listDeposits(ctx.client, ctx.companyId, { ids: depositIds })) : [];
  const live = new Map(deposits.filter((d) => d.state !== 'cancelled').map((d) => [d.id, d]));
  const matched = await onAccount.matchedByVoucher(ctx, rows.map((r) => r.voucherId));
  return rows.map((r) => {
    const v = refs.get(r.voucherId)!;
    const deposit = r.depositIds.map((id) => live.get(id)).find((d) => d !== undefined);
    const state: TdsEntryView['state'] =
      v.status === 'voided' || v.status === 'discarded'
        ? 'cancelled'
        : v.status === 'draft'
          ? 'draft'
          : !deposit
            ? 'recorded'
            : deposit.state === 'paid'
              ? 'deposited'
              : 'depositing';
    const { depositIds: _all, ...rest } = r;
    return {
      ...r,
      voucherStatus: v.status,
      voucherVersion: v.version,
      view: { ...rest, state, voucherNumber: v.number, depositDueOn: tdsDepositDueDate(r.deductionDate.slice(0, 7)), depositId: deposit?.id ?? null, unmatched: r.kind === 'tds' && r.sourceId !== null && v.status === 'posted' && !matched.has(r.voucherId) },
    };
  });
}

// ---------------------------------------------------------------- what is still to be recorded

/** The rate for a party without a certificate: the section's own, or the higher one when there is no usable PAN. */
export function rateFor(section: TdsSection, pan: string | null): { rate: string; reason: TdsRateReason } {
  if (tdsPayeeClassOf(pan) !== null) return { rate: section.rate, reason: 'standard' };
  return { rate: tdsNoPanRate(section.kind, section.rate, section.noPanFloor), reason: 'no_pan' };
}

export async function sectionsOn(ctx: TdsCtx, date: string): Promise<Map<string, TdsSection>> {
  return new Map((await repo.listSections(ctx.client, date)).map((s) => [s.code, s]));
}

interface YearWork {
  documents: TdsDocument[];
  entries: LoadedEntry[];
  partySections: Map<string, string>;
  parties: Map<string, masters.PartyTaxIdentity>;
  pending: TdsPendingResponse['items'];
  excluded: TdsPendingResponse['excluded'];
}

/** One pass over a tax year: every document, every entry, and what is due but not recorded yet. */
async function workYear(ctx: TdsCtx, kind: TdsKind, taxYear: number): Promise<YearWork> {
  const range = tdsYearRange(taxYear);
  const documents = await listDocuments(ctx, kind, taxYear);
  const entries = await loadEntries(
    ctx,
    await repo.listEntries(ctx.client, ctx.companyId, { kind, ...range, sourceIds: documents.map((d) => d.id) }),
  );
  const live = entries.filter((e) => e.view.state !== 'cancelled');
  const partySections = await repo.listPartySections(ctx.client, ctx.companyId, kind);
  const parties = new Map(
    (await masters.getPartyTaxIdentities(ctx.client, ctx.companyId, [...new Set([...documents.map((d) => d.partyId), ...live.map((e) => e.partyId)])])).map((p) => [p.partyId, p]),
  );
  const exclusions = new Map((await repo.listExclusions(ctx.client, ctx.companyId, kind)).map((x) => [keyOf(x.sourceType, x.sourceId), x]));

  const recorded = new Map<string, { base: Decimal; section: string }>();
  for (const e of live) {
    if (e.sourceId === null) continue;
    const key = keyOf(e.sourceType, e.sourceId);
    recorded.set(key, { base: (recorded.get(key)?.base ?? ZERO).plus(e.base), section: e.sectionCode });
  }

  // One limit per party and section. A document counts where its tax was recorded, otherwise under the party's own section.
  const groups = new Map<string, { partyId: string; code: string; items: TdsLimitDocument[] }>();
  const add = (partyId: string, code: string, item: TdsLimitDocument): void => {
    const key = `${partyId}|${code}`;
    const g = groups.get(key) ?? { partyId, code, items: [] };
    g.items.push(item);
    groups.set(key, g);
  };
  const byKey = new Map(documents.map((d) => [keyOf(d.sourceType, d.id), d]));
  for (const [key, d] of byKey) {
    if (exclusions.has(key)) continue;
    const code = recorded.get(key)?.section ?? partySections.get(d.partyId);
    if (code) add(d.partyId, code, { key, date: d.date, amount: d.amount });
  }
  for (const e of live) {
    if (e.sourceType === 'manual' && e.deductionDate >= range.from && e.deductionDate <= range.to) {
      add(e.partyId, e.sectionCode, { key: `manual:${e.id}`, date: e.deductionDate, amount: e.base });
    }
  }

  const sections = await sectionsOn(ctx, range.to);
  const pending: YearWork['pending'] = [];
  for (const g of groups.values()) {
    const section = sections.get(g.code);
    const party = parties.get(g.partyId);
    if (!section || !party) continue;
    for (const [key, due] of applyTdsLimit(section, g.items)) {
      const d = byKey.get(key);
      if (!d || !due.liableOn) continue;
      const done = recorded.get(key)?.base ?? ZERO;
      const base = new Decimal(due.taxable).minus(done);
      const { rate, reason } = rateFor(section, party.pan);
      const tax = base.gt(0) ? tdsTaxOn(base.toFixed(2), rate) : '0.00';
      if (!new Decimal(tax).gt(0)) continue;
      pending.push({
        sourceType: d.sourceType,
        sourceId: d.id,
        sourceNumber: d.number,
        documentDate: d.date,
        partyId: d.partyId,
        partyName: party.name,
        pan: party.pan,
        sectionCode: section.code,
        documentAmount: money(d.amount),
        recordedBase: money(done),
        base: money(base),
        rate,
        rateReason: reason,
        tax,
        liableOn: due.liableOn,
      });
    }
  }
  pending.sort((a, b) => (a.liableOn === b.liableOn ? a.partyName.localeCompare(b.partyName) || a.documentDate.localeCompare(b.documentDate) : a.liableOn < b.liableOn ? -1 : 1));

  const excluded: YearWork['excluded'] = [];
  for (const [key, x] of exclusions) {
    const d = byKey.get(key);
    if (!d) continue;
    excluded.push({
      sourceType: d.sourceType,
      sourceId: d.id,
      sourceNumber: d.number,
      documentDate: d.date,
      partyName: parties.get(d.partyId)?.name ?? '',
      documentAmount: money(d.amount),
      reason: x.reason,
      note: x.note,
    });
  }
  excluded.sort((a, b) => a.documentDate.localeCompare(b.documentDate));
  return { documents, entries, partySections, parties, pending, excluded };
}

const within = (date: string, range: { from: string; to: string }): boolean => date >= range.from && date <= range.to;

/** Parties with documents, no section, and not every document set aside. */
function withoutSection(w: YearWork): number {
  const excluded = new Set(w.excluded.map((x) => keyOf(x.sourceType, x.sourceId)));
  return new Set(w.documents.filter((d) => !excluded.has(keyOf(d.sourceType, d.id)) && !w.partySections.has(d.partyId)).map((d) => d.partyId)).size;
}

export async function getPending(ctx: TdsCtx, query: TdsPeriodQuery): Promise<TdsPendingResponse> {
  const w = await workYear(ctx, query.kind, query.taxYear);
  const range = tdsQuarterRange(query.taxYear, query.quarter);
  return {
    items: w.pending.filter((p) => within(p.liableOn, range)),
    excluded: w.excluded.filter((x) => within(x.documentDate, range)),
    partiesWithoutSection: withoutSection(w),
  };
}

export async function getParties(ctx: TdsCtx, query: TdsYearQuery): Promise<TdsPartyRow[]> {
  const documents = await listDocuments(ctx, query.kind, query.taxYear);
  const partySections = await repo.listPartySections(ctx.client, ctx.companyId, query.kind);
  const identities = await masters.getPartyTaxIdentities(ctx.client, ctx.companyId, [...new Set([...documents.map((d) => d.partyId), ...partySections.keys()])]);
  return identities
    .map((p) => {
      const own = documents.filter((d) => d.partyId === p.partyId);
      return {
        partyId: p.partyId,
        partyName: p.name,
        pan: p.pan,
        sectionCode: partySections.get(p.partyId) ?? null,
        documentCount: own.length,
        yearTotal: sum(own.map((d) => d.amount)),
      };
    })
    .sort((a, b) => new Decimal(b.yearTotal).cmp(a.yearTotal) || a.partyName.localeCompare(b.partyName));
}

// ---------------------------------------------------------------- entries, deposits, summary

export async function getEntries(ctx: TdsCtx, query: TdsPeriodQuery): Promise<LoadedEntry[]> {
  const { from, to } = tdsQuarterRange(query.taxYear, query.quarter);
  return loadEntries(ctx, await repo.listEntries(ctx.client, ctx.companyId, { kind: query.kind, from, to }));
}

export async function depositViews(ctx: TdsCtx, deposits: LoadedDeposit[]): Promise<TdsDepositView[]> {
  const ledgers = await masters.getPostingLedgers(ctx.client, ctx.companyId, [...new Set(deposits.map((d) => d.bankLedgerId))]);
  const names = new Map(ledgers.map((l) => [l.id, l.name]));
  return deposits.map((d) => ({
    id: d.id,
    kind: d.kind,
    state: d.state,
    depositDate: d.depositDate,
    tax: d.tax,
    interest: d.interest,
    fee: d.fee,
    total: sum([d.tax, d.interest, d.fee]),
    bankLedgerId: d.bankLedgerId,
    bankLedgerName: names.get(d.bankLedgerId) ?? '',
    bsrCode: d.bsrCode,
    challanSerial: d.challanSerial,
    entryCount: d.entryIds.length,
    voucherId: d.voucherId,
    voucherNumber: d.voucherNumber,
  }));
}

/** The payments that cover any entry of the quarter, cancelled ones included. */
export async function getDeposits(ctx: TdsCtx, query: TdsPeriodQuery): Promise<TdsDepositView[]> {
  const ids = [...new Set((await getEntries(ctx, query)).flatMap((e) => e.depositIds))];
  if (ids.length === 0) return [];
  return depositViews(ctx, await loadDeposits(ctx, await repo.listDeposits(ctx.client, ctx.companyId, { ids })));
}

export async function getSummary(ctx: TdsCtx, query: TdsPeriodQuery): Promise<TdsSummaryView> {
  const { kind, taxYear, quarter } = query;
  const range = tdsQuarterRange(taxYear, quarter);
  const today = todayIst();
  const w = await workYear(ctx, kind, taxYear);
  const mine = w.entries.filter((e) => within(e.deductionDate, range));
  const booked = mine.filter((e) => e.view.state !== 'cancelled' && e.view.state !== 'draft');
  const pending = w.pending.filter((p) => within(p.liableOn, range));
  const taxOf = (list: LoadedEntry[]): string => sum(list.map((e) => e.tax));
  const paid = booked.filter((e) => e.view.state === 'deposited');
  const depositIds = [...new Set(paid.map((e) => e.view.depositId!))];
  const deposits = depositIds.length > 0 ? await repo.listDeposits(ctx.client, ctx.companyId, { ids: depositIds }) : [];
  const names = await sectionsOn(ctx, range.to);
  const codes = [...new Set(booked.map((e) => e.sectionCode))].sort();
  const settings = await repo.findSettings(ctx.client, ctx.companyId);

  return {
    kind,
    taxYear,
    quarter,
    form: TDS_FORM[kind],
    returnDueOn: tdsReturnDueDate(taxYear, quarter),
    today,
    tax: taxOf(booked),
    deposited: taxOf(paid),
    owed: money(new Decimal(taxOf(booked)).minus(taxOf(paid))),
    draftCount: mine.filter((e) => e.view.state === 'draft').length,
    pendingCount: pending.length,
    pendingTax: sum(pending.map((p) => p.tax)),
    partiesWithoutSection: withoutSection(w),
    missingPanCount: new Set(booked.filter((e) => tdsPayeeClassOf(e.pan) === null).map((e) => e.partyId)).size,
    missingChallanCount: deposits.filter((d) => !d.bsrCode || !d.challanSerial).length,
    tanMissing: !settings?.tan,
    months: range.months.map((month) => {
      const list = booked.filter((e) => e.deductionDate.startsWith(month));
      const open = list.filter((e) => e.view.state !== 'deposited');
      const dueOn = tdsDepositDueDate(month);
      return {
        month,
        tax: taxOf(list),
        deposited: taxOf(list.filter((e) => e.view.state === 'deposited')),
        owed: taxOf(open),
        dueOn,
        overdue: open.length > 0 && today > dueOn,
        interestIfPaidToday: sum(open.map((e) => tdsLateInterest(e.tax, e.deductionDate, today))),
      };
    }),
    sections: codes.map((code) => {
      const list = booked.filter((e) => e.sectionCode === code);
      return { code, name: names.get(code)?.name ?? code, base: sum(list.map((e) => e.base)), tax: taxOf(list), entryCount: list.length };
    }),
    canPost: await journal.canPostDirect(ctx),
  };
}

/** T-6708: tax recorded and not yet paid, this tax year and the one before. */
export async function owedNow(ctx: TdsCtx): Promise<TdsOwed[]> {
  const today = todayIst();
  const from = tdsYearRange(tdsTaxYearOf(today) - 1).from;
  const out: TdsOwed[] = [];
  for (const kind of TDS_KINDS) {
    const entries = await loadEntries(ctx, await repo.listEntries(ctx.client, ctx.companyId, { kind, from, to: today }));
    const open = entries.filter((e) => e.view.state === 'recorded').map((e) => ({ ...e, dueOn: tdsDepositDueDate(e.deductionDate.slice(0, 7)) }));
    const late = open.filter((e) => e.dueOn < today);
    out.push({
      kind,
      owed: sum(open.map((e) => e.tax)),
      payBy: open.map((e) => e.dueOn).sort()[0] ?? null,
      lateTax: sum(late.map((e) => e.tax)),
      interest: sum(late.map((e) => tdsLateInterest(e.tax, e.deductionDate, today))),
    });
  }
  return out;
}

/** The dashboard card: what to pay, what is late, what is still to be recorded, and the next statement. */
export async function getDue(ctx: TdsCtx): Promise<TdsDueView> {
  const today = todayIst();
  const taxYear = tdsTaxYearOf(today);
  // The statement of the last quarter stays the next one to file until its last day has passed.
  const previous = shiftQuarter(today);
  const previousDue = tdsReturnDueDate(previous.taxYear, previous.quarter);
  const returnDueOn = previousDue >= today ? previousDue : tdsReturnDueDate(taxYear, tdsQuarterOf(today));
  const kinds: TdsDueView['kinds'] = [];
  for (const owed of await owedNow(ctx)) {
    const { pending } = await workYear(ctx, owed.kind, taxYear);
    kinds.push({ ...owed, toRecord: pending.filter((p) => p.liableOn <= today).length, form: TDS_FORM[owed.kind], returnDueOn });
  }
  return { today, kinds };
}

/** The quarter before the one `today` is in. */
function shiftQuarter(today: string): { taxYear: number; quarter: ReturnType<typeof tdsQuarterOf> } {
  const start = tdsQuarterRange(tdsTaxYearOf(today), tdsQuarterOf(today)).from;
  const before = new Date(Date.parse(`${start}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  return { taxYear: tdsTaxYearOf(before), quarter: tdsQuarterOf(before) };
}
