import type { ClientFeeInvoicesRequest, ClientFeeInvoicesResponse, ClientFeeListQuery, ClientFeeListResponse, ClientFeeView } from '@books/shared';

import * as repo from './billing.fees.repository.js';
import { today } from './billing.repository.js';
import { asPlatform } from './subscriptions.scope.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { recordOn } from '../audit/audit.service.js';
import * as mastersService from '../masters/masters.service.js';
import * as reviewService from '../review/review.service.js';
import { createDraft } from '../sales/sales.documents.service.js';
import { INVOICE_SPEC } from '../sales/sales.invoices.service.js';
import type { SalesCtx } from '../sales/sales.types.js';
import { toPaginated } from '../tenancy/tenancy.service.js';

/**
 * M43 (Q-PLAN-06 A): a partner's fee is invoiced as an ordinary GST sales invoice from the partner's own company. This makes
 * the drafts; people check and post them on the sales screens like any other invoice, with the same review rules, number
 * series and GST working. The GST comes from the item the user picks: nothing here knows a tax rate.
 *
 * The caller works in the house company with that company's own sales permissions. A partner admin role alone cannot do this,
 * because it never opens books (rule R8).
 */
function toView(row: repo.FeeRow): ClientFeeView {
  return {
    billId: row.id,
    billNumber: row.number,
    clientName: row.subject_name,
    planName: row.plan_name,
    issuedOn: row.issued_on,
    periodStart: row.period_start,
    periodEnd: row.period_end,
    subtotal: row.subtotal,
    total: row.total,
    billStatus: row.status,
    invoice: row.invoice_id && row.invoice_status ? { id: row.invoice_id, number: row.invoice_number, status: row.invoice_status, total: row.invoice_total ?? '0.00' } : null,
  };
}

export async function listClientFees(ctx: SalesCtx, q: ClientFeeListQuery): Promise<ClientFeeListResponse> {
  return asPlatform(ctx.client, async () => {
    const partnerId = await repo.partnerOfHouse(ctx.client, ctx.companyId);
    if (!partnerId) return { ...toPaginated<ClientFeeView>([], 0, q.page, q.pageSize), isHouseCompany: false };
    const { rows, total } = await repo.list(ctx.client, partnerId, ctx.companyId, { waiting: q.status === 'waiting', page: q.page, pageSize: q.pageSize });
    return { ...toPaginated(rows.map(toView), total, q.page, q.pageSize), isHouseCompany: true };
  });
}

/** What an invoice needs to know about client companies. Call with platform reach, and only for companies the caller may bill. */
export const feeClients = repo.clients;

/** The customer in the house company's books: the one used last time, the one with the same GSTIN, the one with the same name, or a new one. */
export async function customerForClient(ctx: SalesCtx, client: repo.ClientRow, parties: mastersService.ReportParty[]): Promise<string> {
  // An inactive match is still the right customer: the draft then says it is inactive, instead of a second one being made.
  const known =
    parties.find((p) => p.id === client.last_customer_id) ??
    (client.gstin ? parties.find((p) => p.gstin === client.gstin) : undefined) ??
    parties.find((p) => p.name.toLowerCase() === client.name.toLowerCase());
  if (known) return known.id;

  reviewService.requireKey(ctx, 'masters.create');
  if (!client.state_code) throw new AppError('BILLING_FEE_CLIENT_STATE_MISSING', { client: client.name });
  const party = await mastersService.createParty(
    ctx.client,
    ctx.companyId,
    {
      name: client.name,
      partyType: 'customer',
      stateCode: client.state_code,
      ...(client.legal_name ? { legalName: client.legal_name } : {}),
      ...(client.gstin ? { gstin: client.gstin } : {}),
      ...(client.pan ? { pan: client.pan } : {}),
      ...(client.address_line1 ? { addressLine1: client.address_line1 } : {}),
      ...(client.address_line2 ? { addressLine2: client.address_line2 } : {}),
      ...(client.city ? { city: client.city } : {}),
      ...(client.pincode ? { pincode: client.pincode } : {}),
    },
    ctx.actor,
  );
  return party.id;
}

/** One draft per bill, in the caller's transaction: all of them, or none. */
export async function invoiceClientFees(ctx: SalesCtx, body: ClientFeeInvoicesRequest): Promise<ClientFeeInvoicesResponse> {
  const { bills, clients, date } = await asPlatform(ctx.client, async () => {
    const partnerId = await repo.partnerOfHouse(ctx.client, ctx.companyId);
    const found = partnerId ? await repo.lockBills(ctx.client, partnerId, ctx.companyId, body.billIds) : [];
    if (found.length !== body.billIds.length) throw new AppError('BILLING_INVOICE_NOT_FOUND');
    const done = found.find((b) => b.invoiced);
    if (done) throw new AppError('BILLING_FEE_ALREADY_INVOICED', { number: done.number });
    const rows = await repo.clients(ctx.client, ctx.companyId, [...new Set(found.map((b) => b.company_id))]);
    return { bills: found, clients: new Map(rows.map((c) => [c.id, c])), date: await today(ctx.client) };
  });

  const parties = await mastersService.listPartiesForReports(ctx.client, ctx.companyId, { types: ['customer', 'both'] });
  const customers = new Map<string, string>();
  for (const bill of bills) {
    let customerId = customers.get(bill.company_id);
    if (!customerId) {
      customerId = await customerForClient(ctx, clients.get(bill.company_id)!, parties);
      customers.set(bill.company_id, customerId);
    }
    const period = bill.period_start && bill.period_end ? ` (${bill.period_start} to ${bill.period_end})` : '';
    const { id } = await createDraft(ctx, INVOICE_SPEC, {
      date,
      customerId,
      pricesIncludeTax: false,
      customerReference: bill.number,
      customerReferenceDate: bill.issued_on,
      lines: [{ itemId: body.itemId, description: `${bill.plan_name}${period}`, quantity: '1', rate: bill.subtotal }],
    });
    await repo.insertLink(ctx.client, { billId: bill.id, companyId: ctx.companyId, documentId: id, userId: ctx.actor.userId });
    await recordOn(
      ctx.client,
      {
        action: AUDIT_ACTIONS.BILLING_FEE_INVOICED,
        scopeType: 'company',
        scopeId: ctx.companyId,
        companyId: ctx.companyId,
        entityType: 'billing_invoice',
        entityId: bill.id,
        summary: { number: bill.number, client: bill.subject_name, salesInvoiceId: id, subtotal: bill.subtotal },
      },
      ctx.actor,
    );
  }
  return { created: bills.length };
}
