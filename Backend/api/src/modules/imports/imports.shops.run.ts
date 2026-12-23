import type { PoolClient } from 'pg';

import { importNothingFound, importOutOfDate } from './imports.errors.js';
import * as repo from './imports.repository.js';
import { buildShopPlan, type ShopContext } from './imports.shops.plan.js';
import { readShopFiles } from './imports.shops.readers.js';
import { eachRow, personCtx, type PurposeSteps } from './imports.steps.js';
import * as accountingService from '../accounting/accounting.service.js';
import type { AccountingCtx } from '../accounting/accounting.types.js';
import * as mastersService from '../masters/masters.service.js';
import * as onlineSales from '../online-sales/online-sales.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/** K15, on the worker: a shop's monthly files become the shop's documents, for the GST returns, and one entry a month each for sales and returns. */
async function loadContext(client: PoolClient, companyId: string): Promise<ShopContext> {
  const ctx: AccountingCtx = { client, companyId, actor: { userId: '' } };
  const company = await tenancyService.getCompanyTaxProfile(client, companyId);
  const settings = await accountingService.getSettings(ctx);
  const years = await accountingService.listFinancialYears(ctx);
  const shops = await onlineSales.listKnownShops(ctx);
  const held: ShopContext['held'] = new Map();
  for (const s of shops) held.set(s.id, new Map((await onlineSales.listIdentities(ctx, s.id)).map((d) => [d.identity, d])));
  return {
    companyStateCode: company.stateCode,
    companyGstin: company.gstin,
    today: (await accountingService.resolveReadDate(ctx, undefined)).today,
    fyStartMonth: await accountingService.getFyStartMonth(ctx),
    booksStart: settings.booksStartDate,
    lockedThrough: settings.lockedThrough,
    closedYears: years.filter((y) => y.status === 'closed'),
    taxRates: (await mastersService.listActiveTaxRates(client, companyId)).map((r) => r.rate),
    shops,
    held,
  };
}

export const shopSteps: PurposeSteps = {
  async read(files, claimed) {
    const read = await readShopFiles(files, claimed.mapping.sheets);
    if (read.sheets.length === 0) throw importNothingFound();
    return async (client, row) => buildShopPlan(read, row.mapping, await loadContext(client, row.companyId));
  },

  async apply(client, row, userId, progress) {
    const ctx = await personCtx(client, row.companyId, userId);
    const wanted = row.analysis?.shop?.shop;
    const { stateCode } = await tenancyService.getCompanyTaxProfile(client, row.companyId);
    if (!wanted || !stateCode) throw importOutOfDate();
    const shop = await onlineSales.useShop(ctx, wanted, stateCode);

    const postings = new Map<string, onlineSales.MonthPosting>();
    let documents = 0;
    const handled = await eachRow(client, row, progress, async (r) => {
      if (r.payload.kind !== 'shop_document' || r.action === 'skip') return null;
      const { kind: _kind, ...d } = r.payload;
      let id: string;
      try {
        id = await onlineSales.addDocument(ctx, shop.id, row.id, d);
      } catch (error) {
        // Another import brought the same document in since the preview.
        if ((error as { code?: string }).code === '23505') throw importOutOfDate();
        throw error;
      }
      documents += 1;
      if (d.status === 'posted') {
        const kind = d.docType === 'invoice' ? 'sales' : 'returns';
        const key = `${d.date.slice(0, 7)}|${kind === 'sales' ? 0 : 1}`;
        const at = postings.get(key);
        const heads = onlineSales.headsOf(d);
        postings.set(key, { kind, month: d.date.slice(0, 7), date: at && at.date > d.date ? at.date : d.date, heads: at ? onlineSales.addHeads(at.heads, heads) : heads });
      }
      return id;
    });
    for (const [, p] of [...postings.entries()].sort(([a], [b]) => a.localeCompare(b))) await onlineSales.postMonth(ctx, shop, row.id, p);
    const { errors } = await repo.countRows(client, row.companyId, row.id);
    return { result: { groups: 0, accounts: 0, items: 0, entries: postings.size, leftOut: errors, shopDocuments: documents }, handled };
  },

  /** The shop and its account stay: next month's file uses them. */
  async undo(client, row, userId, reason, progress) {
    const ctx = await personCtx(client, row.companyId, userId);
    const undone = await onlineSales.undoImport(ctx, row.id, reason);
    await progress(undone);
    return { undone, handled: undone };
  },
};
