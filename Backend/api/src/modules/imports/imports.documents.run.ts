import type { PoolClient } from 'pg';

import type { DocumentPayload } from './imports.books.types.js';
import { buildDocumentPlan, type DocumentContext, type ExistingDocument } from './imports.documents.plan.js';
import { readDocumentSheets, type DocumentRow } from './imports.documents.sheets.js';
import { importNothingFound, importOutOfDate } from './imports.errors.js';
import * as repo from './imports.repository.js';
import { eachRow, personCtx, type PurposeSteps } from './imports.steps.js';
import { financialYearOf } from '../accounting/accounting.rules.js';
import * as accountingService from '../accounting/accounting.service.js';
import type { AccountingCtx } from '../accounting/accounting.types.js';
import * as mastersService from '../masters/masters.service.js';
import * as purchaseImport from '../purchase/purchase.import.service.js';
import * as reviewService from '../review/review.service.js';
import * as salesImport from '../sales/sales.import.service.js';
import * as settingsService from '../settings/settings.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/** K3, on the worker: a sheet of sales and purchases becomes invoices and bills, made by the sales and purchase modules themselves. */
async function loadContext(client: PoolClient, companyId: string, rows: DocumentRow[]): Promise<DocumentContext> {
  const ctx: AccountingCtx = { client, companyId, actor: { userId: '' } };
  const company = await tenancyService.getCompanyTaxProfile(client, companyId);
  const settings = await accountingService.getSettings(ctx);
  const years = await accountingService.listFinancialYears(ctx);
  const fyStartMonth = await accountingService.getFyStartMonth(ctx);
  const numbers = (side: DocumentRow['side']): string[] => [...new Set(rows.filter((r) => r.side === side && r.number !== null).map((r) => r.number!))];
  const year = (date: string): string => financialYearOf(date, fyStartMonth).token;

  const salesNumbers = new Map<string, ExistingDocument>();
  for (const d of await salesImport.listNumbersInUse(ctx, numbers('sales'))) {
    const key = `${year(d.date)}|${d.number.toLowerCase()}`;
    if (!salesNumbers.get(key)?.live) salesNumbers.set(key, d);
  }
  const supplierBills = new Map<string, ExistingDocument>();
  for (const b of await purchaseImport.listBillsByNumber(ctx, numbers('purchases'))) supplierBills.set(`${b.supplierId}|${year(b.date)}|${b.key}`, b);
  const imported = await repo.listImportedDocuments(client, companyId);
  const live = await salesImport.listLive(ctx, imported.map((r) => r.targetId));

  return {
    companyStateCode: company.stateCode,
    companyGstin: company.gstin,
    today: await accountingService.resolveReadDate(ctx, undefined).then((d) => d.today),
    fyStartMonth,
    booksStart: settings.booksStartDate,
    lockedThrough: settings.lockedThrough,
    closedYears: years.filter((y) => y.status === 'closed'),
    inventoryEnabled: await settingsService.isFeatureEnabled(client, companyId, 'inventory'),
    roundOffDefault: (await settingsService.getDocumentDefaults(client, companyId)).roundOff.enabled,
    parties: (await mastersService.listPartiesForReports(client, companyId)).map((p) => ({ id: p.id, name: p.name, gstin: p.gstin, partyType: p.partyType, stateCode: p.stateCode, active: p.status === 'active' })),
    items: (await mastersService.listAllItems(client, companyId)).map((i) => ({
      id: i.id, name: i.name, code: i.code, isService: i.itemType === 'service', hsn: i.hsnCode, taxRateId: i.taxRateId, active: i.status === 'active',
    })),
    taxRates: await mastersService.listActiveTaxRates(client, companyId),
    ledgerNames: new Set((await mastersService.listReportLedgers(client, companyId)).map((l) => l.name.toLowerCase())),
    importedKeys: new Set(imported.filter((r) => live.has(r.targetId)).map((r) => r.sourceKey)),
    salesNumbers,
    supplierBills,
  };
}

export const documentSteps: PurposeSteps = {
  async read(files, claimed) {
    const { rows, sheets } = await readDocumentSheets(files, claimed.mapping.sheets);
    if (sheets.length === 0) throw importNothingFound();
    return async (client, row) => buildDocumentPlan(rows, row.mapping, await loadContext(client, row.companyId, rows), sheets);
  },

  async apply(client, row, userId, progress) {
    const ctx = await personCtx(client, row.companyId, userId);
    const post = {
      sales: !row.mapping.asDrafts && ctx.permissions.has('sales.approve') && (await reviewService.isDirectPostAllowed(ctx, 'sales_invoice')),
      purchases: !row.mapping.asDrafts && ctx.permissions.has('purchase.approve') && (await reviewService.isDirectPostAllowed(ctx, 'purchase_bill')),
    };
    const parties = new Map<string, string>();
    const items = new Map<string, string>();
    const result: Required<Pick<repo.ImportResult, 'invoices' | 'bills' | 'drafts'>> & repo.ImportResult = {
      groups: 0, accounts: 0, items: 0, entries: 0, leftOut: (await repo.countRows(client, row.companyId, row.id)).errors, invoices: 0, bills: 0, drafts: 0,
    };

    const need = (id: string | null | undefined): string => {
      if (!id) throw importOutOfDate();
      return id;
    };
    const makeDocument = async (p: DocumentPayload): Promise<string> => {
      const partyId = need(p.partyId ?? parties.get(p.partyKey));
      const lines = p.lines.map((l) => ({
        itemId: need(l.itemId ?? items.get(l.itemKey)), description: l.description, hsnCode: l.hsn, quantity: l.quantity, rate: l.rate, discount: l.discount, taxRateId: l.taxRateId,
      }));
      const common = { date: p.date, dueDate: p.dueDate, pricesIncludeTax: false, placeOfSupply: p.placeOfSupply, notes: p.notes, ...(p.roundOff === null ? {} : { roundOffEnabled: p.roundOff }) };
      let made: { id: string; posted: boolean };
      if (p.side === 'sales') {
        made = await salesImport.importInvoice(
          ctx,
          { body: { ...common, customerId: partyId, customerReference: p.reference, lines }, numbered: p.number && p.series ? { number: p.number, series: p.series } : null },
          { post: post.sales },
        );
        result.invoices += 1;
      } else {
        made = await purchaseImport.importBill(
          ctx,
          {
            ...common, supplierId: partyId, supplierReference: p.reference, supplierBillNumber: p.number, supplierBillDate: p.date, supplierBillTotal: p.sheetTotal,
            lines: lines.map((l, i) => ({ ...l, reverseCharge: p.lines[i]!.reverseCharge })),
          },
          { post: post.purchases },
        );
        result.bills += 1;
      }
      if (!made.posted) result.drafts += 1;
      return made.id;
    };

    const handled = await eachRow(client, row, progress, async (r) => {
      const p = r.payload;
      if (r.action === 'skip') return null;
      if (p.kind === 'party') {
        if (p.create) {
          const party = await mastersService.createParty(client, row.companyId, p.create, ctx.actor);
          parties.set(p.key, party.id);
          result.accounts += 1;
          return party.id;
        }
        if (p.update) await mastersService.updateParty(client, row.companyId, need(r.targetId), p.update, ctx.actor);
        return null;
      }
      if (p.kind === 'new_item') {
        const item = await mastersService.createItem(client, row.companyId, p.create, ctx.actor);
        items.set(p.key, item.id);
        result.items += 1;
        return item.id;
      }
      if (p.kind === 'document') return makeDocument(p);
      return null;
    });
    return { result, handled };
  },

  /** Customers, suppliers and items stay: other work may use them by now. */
  async undo(client, row, userId, reason, progress) {
    const ctx = await personCtx(client, row.companyId, userId);
    let undone = 0;
    const handled = await eachRow(client, row, progress, async (r) => {
      if (r.payload.kind !== 'document' || r.targetId === null) return null;
      const done = r.payload.side === 'sales' ? await salesImport.withdrawInvoice(ctx, r.targetId, reason) : await purchaseImport.withdrawBill(ctx, r.targetId, reason);
      if (done) undone += 1;
      return null;
    });
    return { undone, handled };
  },
};
