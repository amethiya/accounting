import { BOOK_IMPORT_MAX_VOUCHERS, INDIAN_STATES, type BooksExportQuery, type ImportGroupKey } from '@books/shared';
import { Decimal } from 'decimal.js';
import type { PoolClient } from 'pg';

import { toWorkbook } from './exports.books.excel.js';
import { toTallyXml } from './exports.books.tally.js';
import type { ExportBooks } from './exports.books.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { financialYearOf } from '../accounting/accounting.rules.js';
import * as accountingService from '../accounting/accounting.service.js';
import { recordOn } from '../audit/audit.service.js';
import * as inventoryService from '../inventory/inventory.service.js';
import * as mastersService from '../masters/masters.service.js';
import * as settingsService from '../settings/settings.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * T-2103: a company's books as a file for Tally, or as Excel for BUSY, Miracle and anything else. Nobody is locked in.
 * Balances are those at the start of the period. Entries go out as accounting entries; movements of stock do not.
 */
export interface ExportCtx {
  client: PoolClient;
  companyId: string;
  actor: { userId: string; ip?: string; requestId?: string };
}
export interface ExportFile {
  filename: string;
  contentType: string;
  body: Buffer;
}

const ALL = { page: 1, pageSize: 1_000_000, status: 'all' } as const;
const ZERO = new Decimal(0);

function dayBefore(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

async function loadBooks(ctx: ExportCtx, from: string, to: string, booksStart: string): Promise<ExportBooks> {
  const { client, companyId } = ctx;
  const company = await tenancyService.getCompanyTaxProfile(client, companyId);
  const systemGroups = await mastersService.listSystemGroupIds(client, companyId);
  const keyOf = new Map(Object.entries(systemGroups).map(([key, id]) => [id, key as ImportGroupKey]));
  const groups = await mastersService.listReportGroups(client, companyId);
  const groupName = new Map(groups.map((g) => [g.id, g.name]));
  const ledgers = await mastersService.listReportLedgers(client, companyId);
  const parties = new Map((await mastersService.listParties(client, companyId, ALL)).data.map((p) => [p.ledgerId, p]));
  const banks = new Map((await mastersService.listBankAccounts(client, companyId, ALL)).data.map((b) => [b.ledgerId, b]));
  const items = await mastersService.listAllItems(client, companyId);
  const rates = new Map((await mastersService.listTaxRates(client, companyId, ALL)).data.map((r) => [r.id, r.rate]));

  // Balances at the start of the period. Income and expenses begin each year at nil: what earlier years earned is one figure.
  const fyStart = financialYearOf(from, await accountingService.getFyStartMonth(ctx)).startDate;
  const before = await accountingService.getLedgerNetsBefore(ctx, from);
  const thisYear = await accountingService.getLedgerNetsBefore(ctx, from, fyStart);
  let earlierProfit = ZERO;
  const openings = new Map<string, string>();
  for (const l of ledgers) {
    const own = l.openingDrCr === 'cr' ? new Decimal(l.openingBalance).negated() : new Decimal(l.openingBalance);
    const total = own.plus(before.get(l.id) ?? 0);
    if ((l.nature === 'income' || l.nature === 'expense') && fyStart > booksStart) {
      const kept = new Decimal(thisYear.get(l.id) ?? 0);
      earlierProfit = earlierProfit.plus(total.minus(kept));
      openings.set(l.id, kept.toFixed(2));
    } else openings.set(l.id, total.toFixed(2));
  }

  const stock = new Map(items.map((i) => [i.id, { quantity: i.openingStock, value: new Decimal(i.openingStock).times(i.openingStockRate).toFixed(2) }]));
  if (from > booksStart && (await settingsService.isFeatureEnabled(client, companyId, 'inventory'))) {
    let first = ZERO;
    let now = ZERO;
    const valued = await inventoryService.valuationAsOf(ctx, { asOf: dayBefore(from) });
    for (const s of stock.values()) first = first.plus(s.value);
    for (const r of valued.rows) {
      stock.set(r.itemId, { quantity: r.quantity, value: r.value });
      now = now.plus(r.value);
    }
    // Stock is valued, never posted, so its growth over the earlier years is part of what they earned.
    earlierProfit = earlierProfit.minus(now.minus(first));
  }

  const vouchers = await accountingService.listVouchersForExport(ctx, { from, to, limit: BOOK_IMPORT_MAX_VOUCHERS + 1 });
  if (vouchers.length > BOOK_IMPORT_MAX_VOUCHERS) throw new AppError('BOOKS_EXPORT_TOO_LARGE', { max: BOOK_IMPORT_MAX_VOUCHERS });
  const ledgerName = new Map(ledgers.map((l) => [l.id, l.name]));

  const groupById = new Map(groups.map((g) => [g.id, g]));
  const mainGroupOf = (id: string): string => {
    let at = groupById.get(id);
    while (at && !keyOf.has(at.id) && at.parentId) at = groupById.get(at.parentId);
    return at?.name ?? '';
  };

  // Parents before children, as Tally reads the file from the top.
  const depth = (id: string | null): number => (id === null ? 0 : 1 + depth(groupById.get(id)?.parentId ?? null));
  return {
    companyName: company.name,
    from,
    to,
    groups: groups
      .map((g) => ({ name: g.name, parent: g.parentId ? (groupName.get(g.parentId) ?? null) : null, systemKey: keyOf.get(g.id) ?? null, nature: g.nature, depth: depth(g.parentId) }))
      .sort((a, b) => a.depth - b.depth || a.name.localeCompare(b.name))
      .map(({ depth: _depth, ...g }) => g),
    accounts: ledgers
      .map((l) => {
        const p = parties.get(l.id);
        const b = banks.get(l.id);
        return {
          name: l.name,
          group: l.groupName,
          mainGroup: mainGroupOf(l.groupId),
          opening: openings.get(l.id) ?? '0.00',
          gstin: p?.gstin ?? null,
          state: p ? (INDIAN_STATES.find((s) => s.code === p.stateCode)?.name ?? null) : null,
          pan: p?.pan ?? null,
          phone: p?.phone ?? null,
          email: p?.email ?? null,
          address: [p?.addressLine1, p?.addressLine2].filter((x): x is string => !!x),
          city: p?.city ?? null,
          pincode: p?.pincode ?? null,
          creditDays: p?.creditDays ?? null,
          bank: b ? { accountNumber: b.accountNumber, ifsc: b.ifsc, bankName: b.bankName } : null,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name)),
    items: items.map((i) => ({
      name: i.name,
      unit: i.unit,
      isService: i.itemType === 'service',
      hsn: i.hsnCode,
      gstRate: i.taxRateId ? (rates.get(i.taxRateId) ?? null) : null,
      openingQty: stock.get(i.id)?.quantity ?? '0',
      openingValue: stock.get(i.id)?.value ?? '0.00',
      saleRate: i.saleRate,
      purchaseRate: i.purchaseRate,
    })),
    entries: vouchers.map((v) => ({
      id: v.id,
      type: v.type,
      date: v.date,
      number: v.number,
      reference: v.reference,
      narration: v.narration,
      lines: v.lines.map((l) => ({ account: ledgerName.get(l.ledgerId) ?? '', amount: new Decimal(l.debit).minus(l.credit).toFixed(2) })),
    })),
    earlierProfit: earlierProfit.toFixed(2),
  };
}

export async function exportBooks(ctx: ExportCtx, query: BooksExportQuery): Promise<ExportFile> {
  if (query.to < query.from) throw new AppError('BOOKS_EXPORT_RANGE_INVALID');
  const booksStart = (await accountingService.getSettings(ctx)).booksStartDate;
  const from = query.from < booksStart ? booksStart : query.from;
  if (query.to < from) throw new AppError('BOOKS_EXPORT_RANGE_INVALID');
  const books = await loadBooks(ctx, from, query.to, booksStart);
  await recordOn(
    ctx.client,
    {
      action: AUDIT_ACTIONS.BOOKS_EXPORTED,
      scopeType: 'company',
      scopeId: ctx.companyId,
      companyId: ctx.companyId,
      entityType: 'company',
      entityId: ctx.companyId,
      summary: { format: query.format, from, to: query.to, entries: books.entries.length, accounts: query.masters ? books.accounts.length : 0 },
    },
    ctx.actor,
  );
  const stem = `${books.companyName.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'books'}_${from}_${query.to}`;
  return query.format === 'tally_xml'
    ? { filename: `${stem}_tally.xml`, contentType: 'application/xml; charset=utf-8', body: Buffer.from(toTallyXml(books, query.masters), 'utf8') }
    : { filename: `${stem}.xlsx`, contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', body: await toWorkbook(books, query.masters) };
}
