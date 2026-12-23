import {
  INDIAN_STATES,
  type BalanceSheetResponse,
  type CarryForwardView,
  type CompanyProfile,
  type ItrPackSection,
  type ReportCell,
  type ReportKey,
  type ReportTable,
  type ReportTableColumn,
  type ReportTableRow,
  type YearEndOverview,
} from '@books/shared';
import { Decimal } from 'decimal.js';
import type { TFunction } from 'i18next';

import { getReport } from './reports.registry.js';
import { assertExportSize, dataRowCount, istStamp, moneyOrBlank } from './reports.table.js';
import type { ReportCaller, ReportCtx } from './reports.types.js';
import type { PermissionKey } from '../../db/seeds/permission-matrix.js';
import { formatDate } from '../../lib/format.js';
import * as workingPapers from '../accounting/accounting.working-papers.service.js';
import { carryForward } from '../accounting/accounting.year-end.carry-forward.js';
import * as mastersService from '../masters/masters.service.js';

/**
 * T-2005: what each sheet of the income-tax working papers holds (Q-ITR-01 A). Sheets that exist as reports call the
 * report's own definition, so the workbook cannot differ from the screen. Nothing maps to ITR form codes (Q-ITR-02 A).
 */

/** Q-ITR-03 A: above this many entries the ledger sheet lists totals only. The one place the number lives. */
export const LEDGER_ENTRIES_MAX = 100_000;

export interface PackCtx {
  ctx: ReportCtx;
  caller: ReportCaller;
  t: TFunction;
  /** From the year-end service: status, closing record or live checklist. */
  overview: YearEndOverview;
  assessmentYear: string;
  profile: CompanyProfile;
  interestLedgerIds: string[] | undefined;
}

/** Null means there is nothing to show. */
export interface SectionResult {
  table: ReportTable;
  rows: number;
  /** The table holds totals only (Q-ITR-03 A). */
  tooLarge?: boolean;
}

interface SectionSpec {
  /** D5: on top of the route's `reports.export` and `accounting.view`. */
  needs?: PermissionKey;
  build: (p: PackCtx) => Promise<SectionResult | null>;
}

const label = (labelKey: string): ReportCell => ({ labelKey });
const acct = (p: PackCtx) => ({ client: p.ctx.client, companyId: p.ctx.companyId, actor: p.ctx.actor });
const year = (p: PackCtx) => p.overview.financialYear;
const balance = (signed: Decimal): ReportCell => ({ amount: signed.abs().toFixed(2), side: signed.isNegative() ? 'cr' : 'dr' });
/** DD-MM-YYYY in India, whatever the server's clock. */
const istDate = (iso: string): string => istStamp(new Date(iso)).slice(0, 10);
const money = (v: Decimal): string => v.toFixed(2);

function tableOf(p: PackCtx, columns: ReportTableColumn[], rows: ReportTableRow[], footnoteKeys: string[] = []): SectionResult {
  const table: ReportTable = {
    titleKey: '', // the pack writes its own heading (reports.itr-pack.service.ts)
    subtitle: { range: { from: year(p).startDate, to: year(p).endDate }, filters: [] },
    orientation: 'landscape',
    columns,
    rows,
    footnoteKeys,
  };
  return { table, rows: dataRowCount(table) };
}

/** A registered report for the full year, exactly as its own export lays it out. */
async function reportSection(p: PackCtx, key: ReportKey, params: Record<string, unknown>, isEmpty?: (data: unknown) => boolean): Promise<SectionResult | null> {
  const def = getReport(key);
  if (!def?.toTable) throw new Error(`Report "${key}" is not registered.`);
  const parsed: unknown = def.params.parse(params);
  const data = await def.run(p.ctx, parsed, p.caller, { export: true });
  if (isEmpty?.(data)) return null;
  const table = await def.toTable(p.ctx, data, parsed);
  return { table, rows: dataRowCount(table) };
}

const yearRange = (p: PackCtx) => ({ dateFrom: year(p).startDate, dateTo: year(p).endDate });

// ------------------------------------------------------------------ schedules

const BALANCE_COLUMNS: ReportTableColumn[] = [
  { key: 'name', labelKey: 'col.particulars', kind: 'text' },
  { key: 'opening', labelKey: 'row.opening', kind: 'balance' },
  { key: 'debit', labelKey: 'col.debit', kind: 'money' },
  { key: 'credit', labelKey: 'col.credit', kind: 'money' },
  { key: 'closing', labelKey: 'row.closing', kind: 'balance' },
];

async function schedules(p: PackCtx): Promise<SectionResult | null> {
  const blocks = await workingPapers.schedules(acct(p), year(p));
  const def = getReport('balance_sheet')!;
  const sheet = (await def.run(p.ctx, def.params.parse({ asOf: year(p).endDate }), p.caller, { export: true })) as BalanceSheetResponse;
  const rows: ReportTableRow[] = [];
  for (const b of blocks) {
    for (const r of b.rows) {
      const group = r.kind === 'group';
      rows.push({
        kind: group ? 'group' : 'data',
        depth: Math.min(r.depth, 6),
        cells: {
          name: r.kind === 'stock' ? label('itr.stock') : r.name,
          // The primary group's own amounts are on its total row.
          ...(group && r.depth === 0 ? {} : { opening: balance(r.opening), debit: moneyOrBlank(money(r.debit)), credit: moneyOrBlank(money(r.credit)), closing: balance(r.closing) }),
        },
      });
    }
    rows.push({
      kind: 'subtotal',
      depth: 0,
      cells: {
        name: p.t('itr.totalOf', { name: b.rows[0]!.name }),
        opening: balance(b.total.opening),
        debit: money(b.total.debit),
        credit: money(b.total.credit),
        closing: balance(b.total.closing),
      },
    });
  }
  // The balance sheet's Profit & Loss A/c lines, liabilities shown as credits.
  const pnl = sheet.liabilities.filter((r) => r.id === 'pnl-account' || r.parentId === 'pnl-account');
  for (const r of pnl) {
    rows.push({
      kind: r.parentId ? 'data' : 'group',
      depth: r.parentId ? 1 : 0,
      cells: { name: r.labelKey ? label(r.labelKey) : r.name, closing: balance(new Decimal(r.amounts[0] ?? '0').negated()) },
    });
  }
  return rows.length === 0 ? null : tableOf(p, BALANCE_COLUMNS, rows);
}

// ------------------------------------------------------------ capital accounts

async function capitalAccounts(p: PackCtx): Promise<SectionResult | null> {
  if (p.overview.entityType !== 'proprietorship' && p.overview.entityType !== 'partnership') return null;
  const accounts = await workingPapers.capitalAccounts(acct(p), year(p));
  if (accounts.length === 0) return null;
  const keys = ['opening', 'introduced', 'shareOfResult', 'drawings', 'closing'] as const;
  const cells = (get: (k: (typeof keys)[number]) => Decimal): ReportTableRow['cells'] => Object.fromEntries(keys.map((k) => [k, money(get(k))]));
  const rows: ReportTableRow[] = accounts.map((a) => ({ kind: 'data', depth: 0, cells: { name: a.name, ...cells((k) => a[k]) } }));
  rows.push({ kind: 'total', depth: 0, cells: { name: label('row.total'), ...cells((k) => accounts.reduce((s, a) => s.plus(a[k]), new Decimal(0))) } });
  return tableOf(
    p,
    [
      { key: 'name', labelKey: 'itr.col.capitalLedger', kind: 'text' },
      { key: 'opening', labelKey: 'row.opening', kind: 'signed_money' },
      { key: 'introduced', labelKey: 'itr.col.introduced', kind: 'signed_money' },
      { key: 'shareOfResult', labelKey: 'itr.col.shareOfResult', kind: 'signed_money' },
      { key: 'drawings', labelKey: 'itr.col.drawings', kind: 'signed_money' },
      { key: 'closing', labelKey: 'row.closing', kind: 'signed_money' },
    ],
    rows,
    p.overview.status === 'open' ? ['itr.note.shareNotTransferred'] : [],
  );
}

// ---------------------------------------------------------- debtors, creditors

async function partyBalances(p: PackCtx, group: 'sundry_debtors' | 'sundry_creditors'): Promise<SectionResult | null> {
  const ledgers = await workingPapers.groupClosings(acct(p), group, year(p).endDate);
  if (ledgers.length === 0) return null;
  const parties = new Map((await mastersService.listPartiesForReports(p.ctx.client, p.ctx.companyId)).flatMap((x) => (x.ledgerId ? [[x.ledgerId, x] as const] : [])));
  const rows: ReportTableRow[] = ledgers.map((l) => ({
    kind: 'data',
    depth: 0,
    cells: { name: l.name, pan: parties.get(l.ledgerId)?.pan ?? null, gstin: parties.get(l.ledgerId)?.gstin ?? null, balance: balance(l.closing) },
  }));
  rows.push({ kind: 'total', depth: 0, cells: { name: label('row.total'), balance: balance(ledgers.reduce((s, l) => s.plus(l.closing), new Decimal(0))) } });
  return tableOf(
    p,
    [
      { key: 'name', labelKey: 'col.party', kind: 'text' },
      { key: 'pan', labelKey: 'itr.col.pan', kind: 'text' },
      { key: 'gstin', labelKey: 'col.gstin', kind: 'text' },
      { key: 'balance', labelKey: 'col.balance', kind: 'balance' },
    ],
    rows,
  );
}

// -------------------------------------------------------------- ledger entries

async function ledgerEntries(p: PackCtx): Promise<SectionResult | null> {
  const count = await workingPapers.countLedgerEntries(acct(p), year(p));
  if (count === 0) return null;
  const tooLarge = count > LEDGER_ENTRIES_MAX;
  const rows: ReportTableRow[] = [];
  for (const book of await workingPapers.ledgerBooks(acct(p), year(p), !tooLarge)) {
    rows.push({ kind: 'group', depth: 0, cells: { narration: `${book.name} (${book.groupName})` } });
    rows.push({ kind: 'note', depth: 0, cells: { narration: label('row.opening'), balance: balance(book.opening) } });
    let running = book.opening;
    for (const e of book.entries ?? []) {
      running = running.plus(e.debit).minus(e.credit);
      rows.push({
        kind: 'data',
        depth: 0,
        cells: {
          narration: e.narration, date: e.date, number: e.number, type: label(`voucherType.${e.type}`),
          debit: moneyOrBlank(e.debit), credit: moneyOrBlank(e.credit), balance: balance(running),
        },
      });
    }
    rows.push({ kind: 'subtotal', depth: 0, cells: { narration: label('row.closing'), debit: money(book.debit), credit: money(book.credit), balance: balance(book.closing) } });
  }
  const result = tableOf(
    p,
    [
      { key: 'date', labelKey: 'col.date', kind: 'date' },
      { key: 'number', labelKey: 'col.voucherNumber', kind: 'text' },
      { key: 'type', labelKey: 'col.type', kind: 'text' },
      { key: 'narration', labelKey: 'col.particulars', kind: 'text' },
      { key: 'debit', labelKey: 'col.debit', kind: 'money' },
      { key: 'credit', labelKey: 'col.credit', kind: 'money' },
      { key: 'balance', labelKey: 'col.balance', kind: 'balance' },
    ],
    rows,
    tooLarge ? ['itr.note.tooManyEntries'] : [],
  );
  return { ...result, rows: count, tooLarge };
}

// ------------------------------------------------------------- year-end record

const RECORD_COLUMNS: ReportTableColumn[] = [
  { key: 'item', labelKey: 'col.particulars', kind: 'text' },
  { key: 'detail', labelKey: 'itr.col.detail', kind: 'text' },
  { key: 'count', labelKey: 'itr.col.count', kind: 'count' },
  { key: 'amount', labelKey: 'col.amount', kind: 'signed_money' },
];

async function yearEndRecord(p: PackCtx): Promise<SectionResult | null> {
  const { t, overview } = p;
  const rows: ReportTableRow[] = [];
  const line = (itemKey: string, cells: ReportTableRow['cells'] = {}): void => {
    rows.push({ kind: 'data', depth: 0, cells: { item: t(itemKey), ...cells } });
  };
  const heading = (key: string): void => {
    rows.push({ kind: 'group', depth: 0, cells: { item: t(key) } });
  };
  const c = overview.closing;
  if (!c) {
    heading('itr.record.openChecks');
    if (overview.checks.length === 0) line('itr.record.noChecks');
    for (const x of overview.checks) line(`itr.check.${x.code}`, { detail: t(`itr.severity.${x.severity}`), count: String(x.count), amount: x.amount });
    return tableOf(p, RECORD_COLUMNS, rows);
  }
  heading('itr.record.closing');
  line('itr.record.closedOn', { detail: `${istDate(c.closedAt)} · ${c.closedByName}` });
  line('row.netProfitLoss', { amount: c.netProfit });
  line('row.closingStock', { amount: c.closingStock });
  line('itr.record.journal', { detail: c.transferVoucherNumber ?? t('itr.record.noJournal') });
  for (const a of c.appropriation) rows.push({ kind: 'data', depth: 1, cells: { item: a.ledgerName, detail: `${a.sharePercent}%`, amount: a.amount } });
  line('itr.record.lockedTo', { detail: formatDate(c.lockAfterClose) });
  if (c.note) line('itr.record.note', { detail: c.note });
  heading('itr.record.acknowledged');
  if (c.acknowledgedWarnings.length === 0) line('itr.record.noChecks');
  for (const w of c.acknowledgedWarnings) line(`itr.check.${w.code}`, { count: String(w.count), amount: w.amount });
  const cf: CarryForwardView = await carryForward(acct(p), overview.financialYear.id);
  heading('itr.record.carryForward');
  line(cf.matches ? 'itr.record.carryOk' : 'itr.record.carryDiffers', { count: String(cf.matches ? cf.ledgersCompared : cf.differences.length) });
  for (const d of cf.differences) rows.push({ kind: 'data', depth: 1, cells: { item: d.name, amount: d.delta } });
  return tableOf(p, RECORD_COLUMNS, rows);
}

/** The cover is built last, by the service: it names what is in the workbook. */
export const PACK_SECTIONS: Record<Exclude<ItrPackSection, 'cover'>, SectionSpec> = {
  profit_and_loss: { build: (p) => reportSection(p, 'profit_and_loss', yearRange(p)) },
  balance_sheet: { build: (p) => reportSection(p, 'balance_sheet', { asOf: year(p).endDate }) },
  trial_balance: { build: (p) => reportSection(p, 'trial_balance', { ...yearRange(p), view: 'ledger' }) },
  schedules: { build: schedules },
  capital_accounts: { build: capitalAccounts },
  debtors: { needs: 'masters.view', build: (p) => partyBalances(p, 'sundry_debtors') },
  creditors: { needs: 'masters.view', build: (p) => partyBalances(p, 'sundry_creditors') },
  expense_summary: { needs: 'expenses.view', build: (p) => reportSection(p, 'expense_category_summary', yearRange(p), (d) => (d as { total: number }).total === 0) },
  interest_charges: {
    build: (p) =>
      p.interestLedgerIds?.length === 0
        ? Promise.resolve(null)
        : reportSection(
            p,
            'interest_charges_summary',
            { ...yearRange(p), ...(p.interestLedgerIds ? { ledgerIds: p.interestLedgerIds.join(',') } : {}) },
            (d) => {
              const x = d as { paid: { rows: unknown[] }; received: { rows: unknown[] } };
              return x.paid.rows.length + x.received.rows.length === 0;
            },
          ),
  },
  statement_summary: {
    needs: 'statement.view',
    build: (p) => reportSection(p, 'statement_category_summary', yearRange(p), (d) => (d as { totals: { transactions: number } }).totals.transactions === 0),
  },
  ledger_entries: { build: ledgerEntries },
  year_end_record: { build: yearEndRecord },
};

/** Everything but the ledger entries (which have their own cap) obeys the normal export limit. */
export async function buildSection(p: PackCtx, key: Exclude<ItrPackSection, 'cover'>): Promise<SectionResult | null> {
  const result = await PACK_SECTIONS[key].build(p);
  if (result && key !== 'ledger_entries') assertExportSize(result.rows);
  return result;
}

/** What each omitted section's missing permission is called on the cover. */
export function areaKey(key: Exclude<ItrPackSection, 'cover'>): string {
  return `itr.area.${PACK_SECTIONS[key].needs?.split('.')[0] ?? 'accounting'}`;
}

export function coverTable(
  p: PackCtx,
  info: { included: ItrPackSection[]; omitted: { key: Exclude<ItrPackSection, 'cover'>; reason: 'no_access' | 'no_data' }[]; generated: string },
): ReportTable {
  const { t, profile, overview } = p;
  const rows: ReportTableRow[] = [];
  const line = (key: string, value: string | null): void => {
    rows.push({ kind: 'data', depth: 0, cells: { item: t(key), detail: value ?? '-' } });
  };
  const state = INDIAN_STATES.find((s) => s.code === profile.stateCode)?.name;
  line('itr.cover.company', profile.legalName ?? profile.name);
  line('itr.col.pan', profile.pan);
  line('col.gstin', profile.gstin);
  line('itr.cover.entityType', overview.entityType ? t(`itr.entityType.${overview.entityType}`) : null);
  line('itr.cover.address', [profile.addressLine1, profile.addressLine2, profile.city, state, profile.pincode].filter(Boolean).join(', ') || null);
  line('filter.financialYear', `${overview.financialYear.label} (${formatDate(overview.financialYear.startDate)} ${t('header.to')} ${formatDate(overview.financialYear.endDate)})`);
  line('itr.cover.assessmentYear', p.assessmentYear);
  line(
    'itr.cover.status',
    overview.closing ? t('itr.cover.closed', { date: istDate(overview.closing.closedAt), name: overview.closing.closedByName }) : t('itr.cover.provisional'),
  );
  rows.push({ kind: 'data', depth: 0, cells: { item: info.generated } });
  rows.push({ kind: 'group', depth: 0, cells: { item: t('itr.cover.included') } });
  for (const key of info.included) rows.push({ kind: 'data', depth: 1, cells: { item: t(`itr.section.${key}`), detail: t(`itr.sheet.${key}`) } });
  if (info.omitted.length > 0) {
    rows.push({ kind: 'group', depth: 0, cells: { item: t('itr.cover.omitted') } });
    for (const o of info.omitted) {
      rows.push({
        kind: 'data',
        depth: 1,
        cells: { item: t(`itr.section.${o.key}`), detail: o.reason === 'no_access' ? t('itr.cover.noAccess', { area: t(areaKey(o.key)) }) : t('itr.cover.noData') },
      });
    }
  }
  return {
    titleKey: '',
    subtitle: { filters: [] },
    orientation: 'landscape',
    columns: [
      { key: 'item', labelKey: 'col.particulars', kind: 'text' },
      { key: 'detail', labelKey: 'itr.col.detail', kind: 'text' },
    ],
    rows,
    footnoteKeys: ['itr.note.notFiled'],
  };
}
