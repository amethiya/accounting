import type { BillFirmFeesBody, BillFirmFeesResponse } from '@books/shared';

import * as repo from './firm-fees.repository.js';
import { currentMonth, feeRights, monthRows } from './firm-fees.service.js';
import { afterCommitMark, afterCommitRollbackTo } from '../../common/after-commit.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { recordOn } from '../audit/audit.service.js';
import { todayIst } from '../gst/gst.rules.service.js';
import * as mastersService from '../masters/masters.service.js';
import * as reviewService from '../review/review.service.js';
import { createDraft } from '../sales/sales.documents.service.js';
import * as invoices from '../sales/sales.invoices.service.js';
import type { SalesCtx } from '../sales/sales.types.js';
import { customerForClient, feeClients } from '../subscriptions/billing.fees.service.js';
import { asPlatform } from '../subscriptions/subscriptions.scope.js';

/**
 * T-5802 - bills one month's fees as ordinary GST sales invoices of the firm's own company. The caller works in that
 * company with its own sales rights, and must also hold the firm's fee rights, so neither alone is enough. The GST comes
 * from the chosen service: nothing here knows a tax rate.
 */

const DOCUMENT = 'sales_invoice';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthName = (day: string): string => `${MONTHS[Number(day.slice(5, 7)) - 1]} ${day.slice(0, 4)}`;
/** Written on the invoice, which is an English document like the rest of it. */
const periodWords = (p: { from: string; to: string }): string => (p.from.slice(0, 7) === p.to.slice(0, 7) ? monthName(p.from) : `${monthName(p.from)} to ${monthName(p.to)}`);

/** Undoes only this piece of work when it is refused, and answers with the refusal. */
async function attempt<T>(ctx: SalesCtx, work: () => Promise<T>): Promise<{ ok: true; value: T } | { ok: false; error: AppError }> {
  const mark = afterCommitMark(ctx.client);
  await ctx.client.query('SAVEPOINT firm_fee');
  try {
    const value = await work();
    await ctx.client.query('RELEASE SAVEPOINT firm_fee');
    return { ok: true, value };
  } catch (err) {
    if (!(err instanceof AppError)) throw err;
    await ctx.client.query('ROLLBACK TO SAVEPOINT firm_fee');
    afterCommitRollbackTo(ctx.client, mark);
    return { ok: false, error: err };
  }
}

/** Reasons that concern one client only. Anything else stops the whole run, because it would stop every client. */
const ONE_CLIENT: Partial<Record<AppError['reason'], BillFirmFeesResponse['notBilled'][number]['reason']>> = {
  BILLING_FEE_CLIENT_STATE_MISSING: 'state_missing',
  SALES_CUSTOMER_INVALID: 'customer_inactive',
};

export async function billMonth(ctx: SalesCtx, body: BillFirmFeesBody): Promise<BillFirmFeesResponse> {
  if (body.month > currentMonth()) throw new AppError('FIRM_FEE_MONTH_NOT_STARTED');
  if (body.post) {
    reviewService.requireKey(ctx, 'sales.approve');
    await reviewService.assertDirectPostAllowed({ client: ctx.client, companyId: ctx.companyId, via: ctx.via }, DOCUMENT);
  }

  const { due, itemId, clients } = await asPlatform(ctx.client, async () => {
    const settings = await repo.findSettings(ctx.client, body.firmId);
    const rights = await feeRights(ctx.client, ctx.actor.userId, body.firmId);
    // One answer for "not your firm" and "not this firm's company", so nothing is learnt about another firm.
    if (!rights.edit || settings?.companyId !== ctx.companyId) throw new AppError('FIRM_FEE_SETTINGS_MISSING');
    if (!settings.usable) throw new AppError('FIRM_FEE_SETTINGS_MISSING');
    await repo.lockFees(ctx.client, body.firmId, body.companyIds);
    const rows = await monthRows(ctx.client, body.firmId, ctx.companyId, body.month);
    const waiting = rows.filter((r) => r.state === 'to_bill' && body.companyIds.includes(r.company.id));
    const ids = waiting.map((r) => r.company.id);
    const last = await repo.lastCustomers(ctx.client, body.firmId, ctx.companyId, ids);
    return {
      due: waiting,
      itemId: settings.itemId,
      clients: new Map((await feeClients(ctx.client, ctx.companyId, ids)).map((c) => [c.id, { ...c, last_customer_id: last.get(c.id) ?? c.last_customer_id }])),
    };
  });

  const [item] = await mastersService.getItemsByIds(ctx.client, ctx.companyId, [itemId]);
  const parties = await mastersService.listPartiesForReports(ctx.client, ctx.companyId, { types: ['customer', 'both'] });
  const result: BillFirmFeesResponse = { created: 0, posted: 0, leftAsDraft: [], notBilled: [] };
  for (const row of due) {
    const made = await attempt(ctx, async () =>
      createDraft(ctx, invoices.INVOICE_SPEC, {
        date: todayIst(),
        customerId: await customerForClient(ctx, clients.get(row.company.id)!, parties),
        pricesIncludeTax: false,
        lines: [{ itemId, description: `${row.fee!.description ?? item!.name}, ${periodWords(row.period!)}`, quantity: '1', rate: row.fee!.amount }],
      }),
    );
    if (!made.ok) {
      const reason = ONE_CLIENT[made.error.reason];
      if (!reason) throw made.error;
      result.notBilled.push({ client: row.company.name, reason });
      continue;
    }
    const { id } = made.value;
    await repo.insertBill(ctx.client, { firmId: body.firmId, clientId: row.company.id, ...row.period!, amount: row.fee!.amount, companyId: ctx.companyId, documentId: id, userId: ctx.actor.userId });
    await recordOn(
      ctx.client,
      {
        action: AUDIT_ACTIONS.FIRM_FEE_BILLED,
        scopeType: 'company',
        scopeId: ctx.companyId,
        companyId: ctx.companyId,
        entityType: 'firm_client_fee',
        entityId: row.company.id,
        summary: { client: row.company.name, ...row.period!, amount: row.fee!.amount, salesInvoiceId: id },
      },
      ctx.actor,
    );
    result.created += 1;
    if (!body.post) continue;
    // A draft that cannot be posted, or whose amount needs approval, stays a draft.
    const posted = await attempt(ctx, async () => {
      await reviewService.assertNoApprovalRule({ client: ctx.client, companyId: ctx.companyId, via: ctx.via }, DOCUMENT, id);
      await invoices.post(ctx, id, { expectedVersion: 1 });
    });
    if (posted.ok) result.posted += 1;
    else result.leftAsDraft.push(row.company.name);
  }
  return result;
}
