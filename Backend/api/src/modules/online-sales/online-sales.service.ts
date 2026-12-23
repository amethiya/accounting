import type { ImportShopMapping, OnlineShopsResponse, OnlineShopView, UpdateOnlineShopBody } from '@books/shared';
import { Decimal } from 'decimal.js';
import { randomUUID } from 'node:crypto';

import * as repo from './online-sales.repository.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { assertRecordVersion, auditModule, found, insertRow, updateRow, voucherLines, type ModuleCtx } from '../../common/module-kit.js';
import * as accounting from '../accounting/accounting.service.js';
import * as masters from '../masters/masters.service.js';

/**
 * K15 - online shops. The files a shop gives are read by the imports module; this module keeps the shop, every document
 * the shop issued, and the two entries a month that carry them into the books: what was sold and what came back.
 */
const MODULE = 'online-sales';
accounting.registerVoucherSource('online_shop_month', { ownerModule: MODULE });

export type { NewShopDocument, ShopRecord } from './online-sales.repository.js';

// ------------------------------------------------------------------- shops

export async function listShops(ctx: repo.Db): Promise<OnlineShopsResponse> {
  const shops = await repo.listShops(ctx);
  const months = await repo.listMonths(ctx);
  return { items: shops.map((s) => toView(s, months.filter((m) => m.shopId === s.id))) };
}

function toView(s: repo.ShopRecord, months: repo.ShopMonth[]): OnlineShopView {
  return {
    id: s.id,
    version: s.version,
    platform: s.platform,
    name: s.name,
    gstin: s.gstin,
    partyId: s.partyId,
    documents: months.reduce((n, m) => n + m.documents, 0),
    lastDate: months[0]?.lastDate ?? null,
    months: months.map(({ month, sales, returned, tax }) => ({ month, sales, returned, tax })),
  };
}

/** The shop's GSTIN names it in GSTR-1's table of online shops. */
export async function updateShop(ctx: ModuleCtx, id: string, body: UpdateOnlineShopBody): Promise<OnlineShopView> {
  const shop = found(await repo.findShop(ctx, id));
  assertRecordVersion(shop.version, body.expectedVersion);
  if (shop.gstin !== body.gstin) {
    await updateRow(ctx, 'online_shops', id, { gstin: body.gstin, updated_by: ctx.actor.userId });
    await auditModule(ctx, AUDIT_ACTIONS.ONLINE_SHOP_UPDATED, 'online_shop', id, { name: shop.name, from: shop.gstin, to: body.gstin });
  }
  return toView(found(await repo.findShop(ctx, id)), (await repo.listMonths(ctx)).filter((m) => m.shopId === id));
}

const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The shops the company already sells on, for a file that has just been read. */
export const listKnownShops = (ctx: repo.Db): Promise<repo.ShopRecord[]> => repo.listShops(ctx);
export const listIdentities = repo.listIdentities;

/** The shop of this name, made with its customer account when it is new. A GSTIN learned from the file is kept. */
export async function useShop(ctx: ModuleCtx, wanted: ImportShopMapping, homeState: string): Promise<repo.ShopRecord> {
  const known = (await repo.listShops(ctx)).find((s) => same(s.name, wanted.name));
  if (known) {
    if (wanted.gstin !== null && wanted.gstin !== known.gstin) {
      await updateRow(ctx, 'online_shops', known.id, { gstin: wanted.gstin, updated_by: ctx.actor.userId });
      await auditModule(ctx, AUDIT_ACTIONS.ONLINE_SHOP_UPDATED, 'online_shop', known.id, { name: known.name, from: known.gstin, to: wanted.gstin });
    }
    return known;
  }
  const party = (await masters.listPartiesForReports(ctx.client, ctx.companyId)).find((p) => same(p.name, wanted.name) && p.partyType !== 'supplier' && p.status === 'active');
  let partyId = party?.id;
  if (!partyId) {
    const taken = new Set((await masters.listReportLedgers(ctx.client, ctx.companyId)).map((l) => l.name.toLowerCase()));
    let name = wanted.name;
    for (let n = 1; taken.has(name.toLowerCase()); n += 1) name = `${wanted.name} (online shop${n === 1 ? '' : ` ${n}`})`;
    partyId = (await masters.createParty(ctx.client, ctx.companyId, { name, partyType: 'customer', stateCode: homeState }, ctx.actor)).id;
  }
  const id = await insertRow(ctx, 'online_shops', { platform: wanted.platform, name: wanted.name, gstin: wanted.gstin, party_id: partyId, created_by: ctx.actor.userId, updated_by: ctx.actor.userId });
  await auditModule(ctx, AUDIT_ACTIONS.ONLINE_SHOP_CREATED, 'online_shop', id, { name: wanted.name, platform: wanted.platform, gstin: wanted.gstin });
  return found(await repo.findShop(ctx, id));
}

// --------------------------------------------------------------- documents

export const addDocument = repo.insertDocument;

type Heads = Record<'taxable' | 'igst' | 'cgst' | 'sgst' | 'cess', Decimal>;
export interface MonthPosting {
  kind: 'sales' | 'returns';
  /** YYYY-MM */
  month: string;
  /** The last document's day: the entry is dated then. */
  date: string;
  heads: Heads;
}

/** Enters one month of a shop's sales, or of its returns, in the books. */
export async function postMonth(ctx: ModuleCtx, shop: repo.ShopRecord, importId: string, p: MonthPosting): Promise<void> {
  const total = Object.values(p.heads).reduce((a, h) => a.plus(h), new Decimal(0));
  if (total.isZero()) return;
  const ledgers = await accounting.resolveLedgerDefaults(ctx, ['sales', 'output_igst', 'output_cgst', 'output_sgst', 'output_cess']);
  // What was sold: the shop owes us, against sales and tax. What came back: the other way round.
  const sign = p.kind === 'sales' ? 1 : -1;
  const id = randomUUID();
  const label = `${shop.name}: ${p.kind === 'sales' ? 'sales' : 'returns'} of ${p.month.slice(5)}/${p.month.slice(0, 4)}`;
  const stem = shop.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 20).toUpperCase() || 'SHOP';
  const number = await accounting.freeVoucherNumber(ctx, `${stem}/${p.month}/${p.kind === 'sales' ? 'S' : 'R'}`);
  const voucher = await accounting.postVoucher(
    ctx,
    {
      type: p.kind === 'sales' ? 'sales' : 'credit_note',
      date: p.date,
      narration: label,
      lines: voucherLines([
        { ledgerId: shop.ledgerId, amount: total.times(sign) },
        { ledgerId: ledgers.sales.id, amount: p.heads.taxable.times(-sign) },
        { ledgerId: ledgers.output_igst.id, amount: p.heads.igst.times(-sign) },
        { ledgerId: ledgers.output_cgst.id, amount: p.heads.cgst.times(-sign) },
        { ledgerId: ledgers.output_sgst.id, amount: p.heads.sgst.times(-sign) },
        { ledgerId: ledgers.output_cess.id, amount: p.heads.cess.times(-sign) },
      ]),
      source: { module: MODULE, type: 'online_shop_month', id, groupId: importId },
      numbering: { assigned: { number, seriesKey: `online_shop.${p.kind}`, seq: Number(p.month.replace('-', '')) } },
    },
    { approvedBy: ctx.actor.userId },
  );
  await repo.insertPosting(ctx, { id, shopId: shop.id, importId, kind: p.kind, month: p.month, voucherId: voucher.id });
}

/** Takes back everything one import brought in: its entries are cancelled and its documents no longer count. */
export async function undoImport(ctx: ModuleCtx, importId: string, reason: string): Promise<number> {
  const postings = await repo.listPostings(ctx, importId);
  const refs = await accounting.getVoucherRefs(ctx.client, ctx.companyId, postings.map((p) => p.voucherId));
  for (const v of refs) if (v.status === 'posted') await accounting.voidVoucher(ctx, v.id, { expectedVersion: v.version, reason, viaSourceModule: MODULE });
  return repo.markUndone(ctx, importId);
}

export const headsOf = (d: { taxable: string; igst: string; cgst: string; sgst: string; cess: string }): Heads => ({
  taxable: new Decimal(d.taxable), igst: new Decimal(d.igst), cgst: new Decimal(d.cgst), sgst: new Decimal(d.sgst), cess: new Decimal(d.cess),
});
export const addHeads = (a: Heads, b: Heads): Heads => ({ taxable: a.taxable.plus(b.taxable), igst: a.igst.plus(b.igst), cgst: a.cgst.plus(b.cgst), sgst: a.sgst.plus(b.sgst), cess: a.cess.plus(b.cess) });
