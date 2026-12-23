import { CA_FORMAT_TEXTS, type CaBalanceSheetResponse, type CaFormatHeadBody, type CaFormatNoteBody, type CaFormatText } from '@books/shared';
import { Decimal } from 'decimal.js';

import { missingKey } from './reports.access.js';
import { layOut, ledgersWithMovementNotes } from './reports.ca-format.layout.js';
import * as repository from './reports.ca-format.repository.js';
import { openItemsAsOf } from './reports.outstanding.service.js';
import type { ReportCaller, ReportCtx } from './reports.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import * as caBooks from '../accounting/accounting.ca-format.service.js';
import * as accountingReports from '../accounting/accounting.reports.service.js';
import { recordOn } from '../audit/audit.service.js';
import * as mastersService from '../masters/masters.service.js';

/** T-5801 - the balance sheet in the CA format: gathers the figures, the choices and the written notes, and lays them out. */
const acct = (ctx: ReportCtx) => ({ client: ctx.client, companyId: ctx.companyId, actor: ctx.actor });

/** The same day six months earlier; the month's last day when it has no such day. */
export function sixMonthsBefore(date: string): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const lastDay = new Date(Date.UTC(y, m - 6, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 7, Math.min(d, lastDay))).toISOString().slice(0, 10);
}

async function receivablesOverSixMonths(ctx: ReportCtx, asOf: string): Promise<Decimal> {
  const cutoff = sixMonthsBefore(asOf);
  const items = await openItemsAsOf(ctx, { side: 'receivable', asOf });
  return items
    .filter((i) => (i.dueDate ?? i.date) < cutoff)
    .map((i) => new Decimal(i.balance))
    .filter((v) => v.greaterThan(0))
    .reduce((total, v) => total.plus(v), new Decimal(0));
}

async function textsFor(ctx: ReportCtx, yearStart: string, startMonth: number): Promise<CaFormatText[]> {
  const saved = new Map((await repository.listNotes(ctx.client, ctx.companyId, yearStart)).map((r) => [r.key, r]));
  return CA_FORMAT_TEXTS.map((key) => {
    const row = saved.get(key);
    const ownYear = row?.yearStart === yearStart;
    return {
      key,
      text: row?.body ?? '',
      version: row && ownYear ? row.version : null,
      carriedFrom: row && !ownYear && row.body !== '' ? accountingReports.financialYearOf(row.yearStart, startMonth).label : null,
    };
  });
}

export async function caBalanceSheet(ctx: ReportCtx, asOf: string): Promise<CaBalanceSheetResponse> {
  const books = await caBooks.caFormatBooks(acct(ctx), asOf);
  const chosen = await repository.listHeads(ctx.client, ctx.companyId);
  const { startMonth } = await accountingReports.loadBooks(acct(ctx));
  const ledgerIds = ledgersWithMovementNotes(books.entries, chosen);
  const years = [];
  const overSixMonths = [];
  for (const c of books.columns) {
    if (c.basis === 'opening') {
      years.push(null);
      overSixMonths.push(null);
      continue;
    }
    years.push(await caBooks.caLedgerYears(acct(ctx), { dateFrom: accountingReports.financialYearOf(c.asOf, startMonth).startDate, dateTo: c.asOf }, ledgerIds));
    overSixMonths.push(await receivablesOverSixMonths(ctx, c.asOf));
  }
  const result = layOut({ books, chosen, texts: await textsFor(ctx, books.financialYear.startDate, startMonth), years, overSixMonths });
  if (!result.balanced) console.error('Balance sheet in the CA format does not balance; this is a bug.', { companyId: ctx.companyId, asOf, totals: result.totals });
  return result;
}

/** The routes declare `accounting.edit`; whoever changes the statement must also be allowed to see it. */
function requireView(caller: ReportCaller): void {
  const missing = missingKey(caller, 'balance_sheet_ca', 'view');
  if (missing) throw new AppError('RBAC_PERMISSION_MISSING', { permission: missing });
}

/** `PUT /reports/balance-sheet-ca/heads`. */
export async function moveLedger(ctx: ReportCtx, caller: ReportCaller, body: CaFormatHeadBody): Promise<void> {
  requireView(caller);
  const [ledger] = await mastersService.listReportLedgers(ctx.client, ctx.companyId, [body.ledgerId]);
  if (!ledger || (ledger.nature !== 'asset' && ledger.nature !== 'liability')) throw new AppError('CA_FORMAT_LEDGER_INVALID');
  const before = (await repository.listHeads(ctx.client, ctx.companyId)).get(body.ledgerId) ?? null;
  if (before === body.head) return;
  await repository.setHead(ctx.client, { companyId: ctx.companyId, ...body, userId: ctx.actor.userId });
  await recordOn(
    ctx.client,
    {
      action: AUDIT_ACTIONS.CA_FORMAT_LEDGER_MOVED,
      scopeType: 'company',
      scopeId: ctx.companyId,
      companyId: ctx.companyId,
      entityType: 'ledger',
      entityId: body.ledgerId,
      summary: { from: before, to: body.head },
    },
    ctx.actor,
  );
}

/** `PUT /reports/balance-sheet-ca/notes`. An empty text means this year says nothing, whatever earlier years said. */
export async function saveNote(ctx: ReportCtx, caller: ReportCaller, body: CaFormatNoteBody): Promise<void> {
  requireView(caller);
  const { startMonth } = await accountingReports.loadBooks(acct(ctx));
  const year = accountingReports.financialYearOf(body.asOf, startMonth);
  const version = await repository.saveNote(ctx.client, {
    companyId: ctx.companyId,
    yearStart: year.startDate,
    key: body.key,
    text: body.text,
    expectedVersion: body.expectedVersion,
    userId: ctx.actor.userId,
  });
  if (version === null) throw new AppError('CA_FORMAT_NOTE_CONFLICT');
  await recordOn(
    ctx.client,
    {
      action: AUDIT_ACTIONS.CA_FORMAT_NOTE_SAVED,
      scopeType: 'company',
      scopeId: ctx.companyId,
      companyId: ctx.companyId,
      entityType: 'ca_format_note',
      entityId: ctx.companyId,
      summary: { note: body.key, financialYear: year.label, version, empty: body.text === '' },
    },
    ctx.actor,
  );
}
