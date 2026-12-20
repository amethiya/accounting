import {
  ERROR_CODES,
  type StatementExportAllQuery,
  type StatementExportFormat,
  type StatementExportQuery,
} from '@books/shared';
import { Decimal } from 'decimal.js';
import type { PoolClient } from 'pg';


import * as exportRepo from './statement.export.repository.js';
import * as partiesRepo from './statement.parties.repository.js';
import type { Actor } from './statement.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import type { TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import { STATEMENT_EXPORT_MAX_ROWS } from '../../config/constants.js';
import { CSV_BOM, csvCell, csvRow } from '../../lib/csv.js';
import { buildLedgerWorkbook, type LedgerRowKind, type LedgerRowModel, type SummaryRowModel } from '../../lib/excel.js';
import { recordOn } from '../audit/audit.service.js';
import * as mastersService from '../masters/masters.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * Party-ledger export (T-0404, M2-D17). Synchronous and fully in memory: a
 * failure is a proper JSON error, never a truncated file. Every total is
 * computed here with decimal.js; the workbook contains no formulas.
 */

export interface ExportFile {
  body: Buffer | string;
  filename: string;
  contentType: string;
}

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const CSV_TYPE = 'text/csv; charset=utf-8';
const ZERO = new Decimal(0);

const TYPE_LABEL: Record<string, string> = { customer: 'Customer', supplier: 'Supplier', both: 'Both', ledger: 'Ledger' };

interface Totals {
  count: number;
  out: Decimal;
  in: Decimal;
  purchaseOut: Decimal;
  purchaseIn: Decimal;
  salesOut: Decimal;
  salesIn: Decimal;
}

function emptyTotals(): Totals {
  return { count: 0, out: ZERO, in: ZERO, purchaseOut: ZERO, purchaseIn: ZERO, salesOut: ZERO, salesIn: ZERO };
}

function addTo(totals: Totals, row: exportRepo.ExportRow): void {
  const debit = row.debit === null ? ZERO : new Decimal(row.debit);
  const credit = row.credit === null ? ZERO : new Decimal(row.credit);
  totals.count += 1;
  totals.out = totals.out.plus(debit);
  totals.in = totals.in.plus(credit);
  if (row.side === 'purchase') {
    totals.purchaseOut = totals.purchaseOut.plus(debit);
    totals.purchaseIn = totals.purchaseIn.plus(credit);
  } else {
    totals.salesOut = totals.salesOut.plus(debit);
    totals.salesIn = totals.salesIn.plus(credit);
  }
}

function mergeTotals(into: Totals, from: Totals): void {
  into.count += from.count;
  into.out = into.out.plus(from.out);
  into.in = into.in.plus(from.in);
  into.purchaseOut = into.purchaseOut.plus(from.purchaseOut);
  into.purchaseIn = into.purchaseIn.plus(from.purchaseIn);
  into.salesOut = into.salesOut.plus(from.salesOut);
  into.salesIn = into.salesIn.plus(from.salesIn);
}

const fixed = (value: Decimal): string => value.toFixed(2);

function mastersLabel(name: string | null, type: string | null): string {
  if (name === null) return '';
  return type === null ? name : `${name} (${TYPE_LABEL[type] ?? type})`;
}

function last4(accountNumber: string): string {
  const digits = accountNumber.replace(/\s/g, '');
  return digits.slice(-4);
}

function ddmmyyyy(iso: string): string {
  const [year, month, day] = iso.split('-');
  return `${day}-${month}-${year}`;
}

/** Filename characters are only `[A-Za-z0-9_-]`. */
function slug(text: string): string {
  const cleaned = text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
  return cleaned === '' ? 'party' : cleaned;
}

function filenameFor(scope: string, query: { dateFrom?: string | undefined; dateTo?: string | undefined }, format: StatementExportFormat): string {
  return `statement-ledger_${scope}_${query.dateFrom ?? 'all'}_${query.dateTo ?? 'all'}.${format}`;
}

function checkDateRange(query: { dateFrom?: string | undefined; dateTo?: string | undefined }): void {
  if (query.dateFrom !== undefined && query.dateTo !== undefined && query.dateFrom > query.dateTo) {
    throw new AppError('STATEMENT_DATE_RANGE_INVALID', undefined, {
      fieldIssues: { dateFrom: [{ code: 'DATE_RANGE_INVALID' }], dateTo: [{ code: 'DATE_RANGE_INVALID' }] },
    });
  }
}

async function filterDescription(
  client: PoolClient,
  companyId: string,
  query: { dateFrom?: string | undefined; dateTo?: string | undefined; side?: string | undefined; bankAccountId?: string | undefined },
): Promise<string> {
  const range =
    query.dateFrom || query.dateTo
      ? `${query.dateFrom ? ddmmyyyy(query.dateFrom) : 'start'} to ${query.dateTo ? ddmmyyyy(query.dateTo) : 'latest'}`
      : 'All dates';
  const side = query.side === 'purchase' ? 'Purchase side' : query.side === 'sales' ? 'Sales side' : 'Both sides';
  let bank = 'All bank accounts';
  if (query.bankAccountId) {
    try {
      bank = (await mastersService.getBankAccount(client, companyId, query.bankAccountId)).name;
    } catch (error) {
      if (!(error instanceof AppError) || error.code !== ERROR_CODES.NOT_FOUND) throw error;
      bank = 'Selected bank account';
    }
  }
  return `${range} · ${side} · ${bank}`;
}

interface Built {
  rows: LedgerRowModel[];
  summary: SummaryRowModel[];
  grand: Totals;
  partyCount: number;
}

function blankRow(kind: LedgerRowKind, party: string, mastersParty: string): LedgerRowModel {
  return {
    kind,
    party,
    mastersParty,
    date: null,
    narration: '',
    reference: '',
    bankAccount: '',
    statementFile: '',
    side: '',
    moneyOut: null,
    moneyIn: null,
    bankBalance: null,
    net: null,
  };
}

/** Groups the ordered rows per party, computes running net and totals, and lays out the ledger rows. */
function build(rows: exportRepo.ExportRow[], fixedParty?: { name: string; mastersParty: string }): Built {
  const out: LedgerRowModel[] = [];
  const summary: SummaryRowModel[] = [];
  const grand = emptyTotals();

  const groups = new Map<string, exportRepo.ExportRow[]>();
  for (const row of rows) {
    const list = groups.get(row.partyId) ?? [];
    list.push(row);
    groups.set(row.partyId, list);
  }

  const flush = (partyName: string, mastersParty: string, list: exportRepo.ExportRow[]): void => {
    const totals = emptyTotals();
    let running = ZERO;
    for (const row of list) {
      addTo(totals, row);
      const debit = row.debit === null ? ZERO : new Decimal(row.debit);
      const credit = row.credit === null ? ZERO : new Decimal(row.credit);
      running = running.plus(credit).minus(debit);
      out.push({
        kind: 'txn',
        party: partyName,
        mastersParty,
        date: row.txnDate,
        narration: row.narration,
        reference: row.reference ?? '',
        bankAccount: `${row.bankAccountName} ••${last4(row.accountNumber)}`,
        statementFile: row.statementFile,
        side: row.side === 'purchase' ? 'Purchase' : 'Sales',
        moneyOut: row.debit,
        moneyIn: row.credit,
        bankBalance: row.runningBalance,
        net: fixed(running),
      });
    }
    const total = blankRow('party_total', `${partyName} — Total`, mastersParty);
    total.narration = `${totals.count} transactions`;
    total.moneyOut = fixed(totals.out);
    total.moneyIn = fixed(totals.in);
    total.net = fixed(totals.in.minus(totals.out));
    out.push(total);

    // Side subtotals: the money out / money in / net of the rows on that side.
    const purchase = blankRow('party_purchase_total', `${partyName} — Purchase side total`, mastersParty);
    purchase.moneyOut = fixed(totals.purchaseOut);
    purchase.moneyIn = fixed(totals.purchaseIn);
    purchase.net = fixed(totals.purchaseIn.minus(totals.purchaseOut));
    out.push(purchase);
    const sales = blankRow('party_sales_total', `${partyName} — Sales side total`, mastersParty);
    sales.moneyOut = fixed(totals.salesOut);
    sales.moneyIn = fixed(totals.salesIn);
    sales.net = fixed(totals.salesIn.minus(totals.salesOut));
    out.push(sales);

    summary.push({
      party: partyName,
      mastersParty,
      transactions: totals.count,
      purchaseTotal: fixed(totals.purchaseOut.plus(totals.purchaseIn)),
      salesTotal: fixed(totals.salesOut.plus(totals.salesIn)),
      moneyOut: fixed(totals.out),
      moneyIn: fixed(totals.in),
      net: fixed(totals.in.minus(totals.out)),
      isGrandTotal: false,
    });
    mergeTotals(grand, totals);
  };

  if (groups.size === 0 && fixedParty) {
    flush(fixedParty.name, fixedParty.mastersParty, []);
  }
  for (const list of groups.values()) {
    const first = list[0]!;
    flush(first.partyName, mastersLabel(first.mastersName, first.mastersType), list);
  }

  return { rows: out, summary, grand, partyCount: groups.size };
}

function grandSummaryRow(grand: Totals): SummaryRowModel {
  return {
    party: 'Grand total',
    mastersParty: '',
    transactions: grand.count,
    purchaseTotal: fixed(grand.purchaseOut.plus(grand.purchaseIn)),
    salesTotal: fixed(grand.salesOut.plus(grand.salesIn)),
    moneyOut: fixed(grand.out),
    moneyIn: fixed(grand.in),
    net: fixed(grand.in.minus(grand.out)),
    isGrandTotal: true,
  };
}

// ---------------------------------------------------------------------- CSV

const CSV_HEADERS = [
  'Row type',
  'Party',
  'Masters party',
  'Date',
  'Narration',
  'Reference',
  'Bank account',
  'Statement file',
  'Side',
  'Money out (Dr)',
  'Money in (Cr)',
  'Bank balance',
  'Party running net (In − Out)',
];

function csvLine(kind: string, row: LedgerRowModel): string {
  return csvRow([
    kind,
    csvCell(row.party, { kind: 'text' }),
    csvCell(row.mastersParty, { kind: 'text' }),
    csvCell(row.date === null ? null : ddmmyyyy(row.date), { kind: 'date' }),
    csvCell(row.narration, { kind: 'text' }),
    csvCell(row.reference, { kind: 'text' }),
    csvCell(row.bankAccount, { kind: 'text' }),
    csvCell(row.statementFile, { kind: 'text' }),
    csvCell(row.side, { kind: 'text' }),
    csvCell(row.moneyOut, { kind: 'number' }),
    csvCell(row.moneyIn, { kind: 'number' }),
    csvCell(row.bankBalance, { kind: 'number' }),
    csvCell(row.net, { kind: 'number' }),
  ]);
}

function buildCsv(built: Built, includeGrand: boolean): string {
  let text = CSV_BOM + csvRow(CSV_HEADERS.map((header) => csvCell(header, { kind: 'number' })));
  for (const row of built.rows) text += csvLine(row.kind, row);
  if (includeGrand) {
    const grand = blankRow('grand_total', 'Grand total', '');
    grand.narration = `${built.grand.count} transactions`;
    grand.moneyOut = fixed(built.grand.out);
    grand.moneyIn = fixed(built.grand.in);
    grand.net = fixed(built.grand.in.minus(built.grand.out));
    text += csvLine('grand_total', grand);
  }
  return text;
}

// ------------------------------------------------------------------- export

async function assertUnderCap(client: PoolClient, companyId: string, selection: exportRepo.ExportSelection): Promise<void> {
  const count = await exportRepo.countExportRows(client, companyId, selection);
  if (count > STATEMENT_EXPORT_MAX_ROWS) {
    throw new AppError('STATEMENT_EXPORT_TOO_MANY_ROWS', { count });
  }
}

async function headerLines(
  client: PoolClient,
  companyId: string,
  actor: Actor,
  tenancy: TenancyContext,
  query: { dateFrom?: string | undefined; dateTo?: string | undefined; side?: string | undefined; bankAccountId?: string | undefined },
  partyLine: string | null,
): Promise<string[]> {
  const company = await tenancyService.getCompany(client, actor.userId ?? '', tenancy, companyId);
  const userName = actor.userId ? await exportRepo.findUserName(client, actor.userId) : null;
  const generated = new Date().toISOString().replace('T', ' ').slice(0, 16);
  return [
    company.name,
    ...(partyLine !== null ? [partyLine] : ['All parties']),
    await filterDescription(client, companyId, query),
    `Generated ${generated} UTC${userName ? ` by ${userName}` : ''}`,
  ];
}

export async function exportParty(
  client: PoolClient,
  companyId: string,
  actor: Actor,
  tenancy: TenancyContext,
  partyId: string,
  query: StatementExportQuery,
): Promise<ExportFile> {
  checkDateRange(query);
  const party = await partiesRepo.findPartyWithCounts(client, companyId, partyId);
  if (!party) throw new AppError('STATEMENT_PARTY_NOT_FOUND');
  if (party.status === 'merged') throw new AppError('STATEMENT_PARTY_MERGED_EXPORT');

  const selection: exportRepo.ExportSelection = {
    partyId,
    ...(query.side !== undefined ? { side: query.side } : {}),
    ...(query.dateFrom !== undefined ? { dateFrom: query.dateFrom } : {}),
    ...(query.dateTo !== undefined ? { dateTo: query.dateTo } : {}),
    ...(query.bankAccountId !== undefined ? { bankAccountId: query.bankAccountId } : {}),
  };
  await assertUnderCap(client, companyId, selection);
  const rows = await exportRepo.listExportRows(client, companyId, selection);

  const mastersParty =
    party.linkedLedgerName !== null ? mastersLabel(party.linkedLedgerName, 'ledger') : mastersLabel(party.linkedName, party.linkedType);
  const built = build(rows, { name: party.name, mastersParty });
  const filename = filenameFor(slug(party.name), query, query.format);

  let file: ExportFile;
  if (query.format === 'csv') {
    file = { body: buildCsv(built, false), filename, contentType: CSV_TYPE };
  } else {
    const lines = await headerLines(client, companyId, actor, tenancy, query, `${party.name}${mastersParty ? ` · ${party.linkedLedgerName !== null ? 'Settled to' : 'Masters'}: ${mastersParty}` : ''}`);
    const buffer = await buildLedgerWorkbook({ scope: 'party', headerLines: lines, rows: built.rows, summary: built.summary });
    file = { body: buffer, filename, contentType: XLSX_TYPE };
  }

  await recordOn(
    client,
    {
      action: AUDIT_ACTIONS.STATEMENT_EXPORTED,
      scopeType: 'company',
      scopeId: companyId,
      companyId,
      entityType: 'statement_party',
      entityId: partyId,
      summary: auditSummary('party', partyId, query, built),
    },
    actor,
  );
  return file;
}

export async function exportAllParties(
  client: PoolClient,
  companyId: string,
  actor: Actor,
  tenancy: TenancyContext,
  query: StatementExportAllQuery,
): Promise<ExportFile> {
  checkDateRange(query);
  const selection: exportRepo.ExportSelection = {
    ...(query.side !== undefined ? { side: query.side } : {}),
    ...(query.dateFrom !== undefined ? { dateFrom: query.dateFrom } : {}),
    ...(query.dateTo !== undefined ? { dateTo: query.dateTo } : {}),
    ...(query.bankAccountId !== undefined ? { bankAccountId: query.bankAccountId } : {}),
    ...(query.linked !== undefined ? { linked: query.linked } : {}),
  };
  await assertUnderCap(client, companyId, selection);
  const rows = await exportRepo.listExportRows(client, companyId, selection);
  const built = build(rows);
  const filename = filenameFor('all-parties', query, query.format);

  let file: ExportFile;
  if (query.format === 'csv') {
    file = { body: buildCsv(built, true), filename, contentType: CSV_TYPE };
  } else {
    const lines = await headerLines(client, companyId, actor, tenancy, query, null);
    const buffer = await buildLedgerWorkbook({
      scope: 'all',
      headerLines: lines,
      rows: built.rows,
      summary: [...built.summary, grandSummaryRow(built.grand)],
    });
    file = { body: buffer, filename, contentType: XLSX_TYPE };
  }

  await recordOn(
    client,
    {
      action: AUDIT_ACTIONS.STATEMENT_EXPORTED,
      scopeType: 'company',
      scopeId: companyId,
      companyId,
      entityType: 'statement_export',
      summary: auditSummary('all', undefined, query, built),
    },
    actor,
  );
  return file;
}

/** No narration text and no account numbers: ids, counts, totals and the filters only. */
function auditSummary(
  scope: 'party' | 'all',
  partyId: string | undefined,
  query: StatementExportAllQuery | StatementExportQuery,
  built: Built,
): Record<string, unknown> {
  const filters: Record<string, unknown> = {};
  for (const key of ['dateFrom', 'dateTo', 'side', 'bankAccountId'] as const) {
    if (query[key] !== undefined) filters[key] = query[key];
  }
  if ('linked' in query && query.linked !== undefined) filters['linked'] = query.linked;
  return {
    scope,
    ...(partyId !== undefined ? { partyId } : {}),
    format: query.format,
    filters,
    rowCount: built.grand.count,
    partyCount: built.partyCount,
    totalDebit: fixed(built.grand.out),
    totalCredit: fixed(built.grand.in),
  };
}
