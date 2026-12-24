import { DRAFT_BILLS_MAX, periodLabel, type DraftBillSkipReason, type MakeDraftBillsBody, type MakeDraftBillsResponse } from '@books/shared';
import { Decimal } from 'decimal.js';

import { gst2bNotUploaded } from './gst.errors.js';
import type { PortalRowRecord } from './gst.itc-match.repository.js';
import { evaluate, findRow } from './gst.itc-match.service.js';
import type { GstCtx } from './gst.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { recordOn } from '../audit/audit.service.js';
import * as mastersService from '../masters/masters.service.js';
import * as purchaseImport from '../purchase/purchase.import.service.js';
import * as reviewService from '../review/review.service.js';
import { assertDocumentChangeAllowed } from '../subscriptions/subscriptions.entitlements.js';

/**
 * K2: turns bills found only in GSTR-2B into draft purchase bills. The file says who, when, how much and which tax, but
 * not what was bought, so each draft has one line that a person replaces or approves. Nothing is ever posted here.
 */
type Party = Awaited<ReturnType<typeof mastersService.listPartiesForReports>>[number];
type Rate = Awaited<ReturnType<typeof mastersService.listActiveTaxRates>>[number];

const HUNDRED = new Decimal(100);

/** The active rate closest to the tax reported; `exact` is false for a bill of several rates. */
function rateOf(rates: Rate[], row: PortalRowRecord): { rate: Rate; exact: boolean } | null {
  const taxable = new Decimal(row.taxable);
  const tax = new Decimal(row.igst).plus(row.cgst).plus(row.sgst);
  const cess = new Decimal(row.cess);
  const off = (r: Rate): Decimal => taxable.times(r.rate).div(HUNDRED).minus(tax).abs().plus(taxable.times(r.cessRate).div(HUNDRED).minus(cess).abs());
  const best = [...rates].sort((a, b) => off(a).cmp(off(b)) || new Decimal(a.cessRate).cmp(b.cessRate))[0];
  return best ? { rate: best, exact: off(best).lte(1) } : null;
}

export async function makeDraftBills(ctx: GstCtx, person: reviewService.ReviewCtx, body: MakeDraftBillsBody): Promise<MakeDraftBillsResponse> {
  reviewService.requireKey(person, 'purchase.create');
  await assertDocumentChangeAllowed(ctx.client, ctx.companyId, person.via, 'purchase');
  // Two clicks, or two people, must not make the same bill twice.
  await ctx.client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`gst-draft-bills:${ctx.companyId}`]);
  const ev = await evaluate(ctx, body.period);
  if (!ev.upload) throw gst2bNotUploaded();

  const created: MakeDraftBillsResponse['created'] = [];
  const skipped: MakeDraftBillsResponse['skipped'] = [];
  const parties = await mastersService.listPartiesForReports(ctx.client, ctx.companyId);
  const byGstin = new Map<string, Party>(parties.filter((p) => p.gstin).map((p) => [p.gstin!.toUpperCase(), p]));
  const names = new Set((await mastersService.listReportLedgers(ctx.client, ctx.companyId)).map((l) => l.name.toLowerCase()));
  const items = new Map((await mastersService.listAllItems(ctx.client, ctx.companyId)).map((i) => [i.name.toLowerCase(), i.id]));
  const rates = await mastersService.listActiveTaxRates(ctx.client, ctx.companyId);
  let newSuppliers = 0;

  const keys =
    body.rowKeys ??
    ev.rows.flatMap((r) => {
      const row = r.engine.status === 'portal_only' && r.engine.rowKey ? ev.portalRows.get(r.engine.rowKey) : undefined;
      return row?.docType === 'invoice' ? [row.rowKey] : [];
    });
  const entered = await purchaseImport.listBillsByNumber(ctx, keys.flatMap((k) => ev.portalRows.get(k)?.docNumber ?? []));

  async function supplierFor(row: PortalRowRecord): Promise<string> {
    const gstin = row.supplierGstin.toUpperCase();
    const known = byGstin.get(gstin);
    if (known) {
      if (known.partyType === 'customer') await mastersService.updateParty(ctx.client, ctx.companyId, known.id, { partyType: 'both' }, ctx.actor);
      return known.id;
    }
    const wanted = (row.supplierName ?? gstin).trim().slice(0, 150);
    const name = names.has(wanted.toLowerCase()) ? `${wanted} (${gstin})` : wanted;
    return (await mastersService.createParty(ctx.client, ctx.companyId, { name, partyType: 'supplier', gstin, pan: gstin.slice(2, 12), stateCode: gstin.slice(0, 2) }, ctx.actor)).id;
  }
  /** `Purchases at 18%`: a service, so that no stock moves for goods nobody has named. */
  async function itemFor(rate: Rate): Promise<string> {
    const name = `Purchases at ${new Decimal(rate.rate).toFixed()}%${new Decimal(rate.cessRate).isZero() ? '' : ` + ${new Decimal(rate.cessRate).toFixed()}% cess`}`;
    return items.get(name.toLowerCase()) ?? (await mastersService.createItem(ctx.client, ctx.companyId, { name, itemType: 'service', unit: 'OTH', taxRateId: rate.id }, ctx.actor, { allowMissingHsn: true })).id;
  }

  let left = 0;
  for (const key of new Set(keys)) {
    const row = ev.portalRows.get(key);
    const supplierName = row?.supplierName ?? row?.supplierGstin ?? '';
    const skip = (reason: DraftBillSkipReason): void => void skipped.push({ rowKey: key, number: row?.docNumber ?? '', supplierName, reason });
    if (!row || findRow(ev, key)?.engine.status !== 'portal_only') {
      skip('not_waiting');
      continue;
    }
    if (row.docType !== 'invoice') {
      skip('not_an_invoice');
      continue;
    }
    const known = byGstin.get(row.supplierGstin.toUpperCase());
    if (known && known.status !== 'active') {
      skip('supplier_inactive');
      continue;
    }
    const numberKey = purchaseImport.billNumberKey(row.docNumber);
    if (known && entered.some((b) => b.supplierId === known.id && b.key === numberKey)) {
      skip('already_entered');
      continue;
    }
    if (created.length >= DRAFT_BILLS_MAX) {
      left += 1;
      continue;
    }
    const picked = rateOf(rates, row);
    if (!picked) {
      skip('refused');
      continue;
    }

    // One bill that is refused must leave nothing behind and must not stop the others.
    await ctx.client.query('SAVEPOINT draft_bill');
    try {
      const supplierId = await supplierFor(row);
      const itemId = await itemFor(picked.rate);
      const { id } = await purchaseImport.importBill(
        person,
        {
          supplierId,
          supplierBillNumber: row.docNumber,
          supplierBillDate: row.docDate,
          supplierBillTotal: row.invoiceValue,
          date: row.docDate,
          pricesIncludeTax: false,
          ...(row.placeOfSupply ? { placeOfSupply: row.placeOfSupply } : {}),
          notes: `Made from the GST file (GSTR-2B) of ${periodLabel(body.period)}. Put in the items that were bought${picked.exact ? '' : ', and check the GST rates: the bill has more than one'}.`,
          lines: [{ itemId, quantity: '1', rate: new Decimal(row.taxable).toFixed(4), discount: null, taxRateId: picked.rate.id, reverseCharge: row.reverseCharge }],
        },
        { post: false },
      );
      await ctx.client.query('RELEASE SAVEPOINT draft_bill');
      if (!known) {
        newSuppliers += 1;
        const made = (await mastersService.listPartiesForReports(ctx.client, ctx.companyId)).find((p) => p.id === supplierId)!;
        byGstin.set(row.supplierGstin.toUpperCase(), made);
        names.add(made.name.toLowerCase());
      }
      for (const i of await mastersService.getItemsByIds(ctx.client, ctx.companyId, [itemId])) items.set(i.name.toLowerCase(), i.id);
      entered.push({ id, status: 'draft', supplierId, key: numberKey, date: row.docDate, total: row.invoiceValue, live: true });
      created.push({ rowKey: key, billId: id, number: row.docNumber, supplierName, checkRate: !picked.exact });
    } catch (error) {
      await ctx.client.query('ROLLBACK TO SAVEPOINT draft_bill');
      if (!(error instanceof AppError)) throw error;
      skip('refused');
    }
  }

  if (created.length > 0) {
    await recordOn(
      ctx.client,
      {
        action: AUDIT_ACTIONS.GST_DRAFT_BILLS_MADE, scopeType: 'company', scopeId: ctx.companyId, companyId: ctx.companyId, entityType: 'gst_2b_upload', entityId: ev.upload.id,
        summary: { period: body.period, created: created.length, skipped: skipped.length, newSuppliers },
      },
      ctx.actor,
    );
  }
  return { created, skipped, newSuppliers, left };
}
