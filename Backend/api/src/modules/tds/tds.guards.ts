import './tds.invoice-tcs.js';
import * as held from './tds.held.service.js';
import * as read from './tds.read.service.js';
import * as repo from './tds.repository.js';
import type { TdsCtx } from './tds.types.js';
import * as write from './tds.write.service.js';
import { AppError } from '../../common/errors.js';
import { registerVoucherChangeGuard, registerVoucherVoidGuard } from '../accounting/accounting.service.js';

/**
 * T-4901 - keeps tax records and vouchers in step when somebody works from the voucher or bill screens. Registered at
 * module load (tds.routes imports this file); accounting runs them inside the changing transaction.
 */

/** A bill, expense or invoice that tax is recorded on cannot be voided until the tax entry is cancelled. */
for (const sourceType of ['purchase_bill', 'expense', 'sales_invoice']) {
  registerVoucherVoidGuard(sourceType, async (ctx, sourceId) => {
    await repo.lockCompany(ctx.client, ctx.companyId);
    const tdsCtx = ctx as unknown as TdsCtx;
    const live = await write.liveEntriesOn(tdsCtx, sourceId);
    // TCS charged on the invoice itself goes with the invoice, unless it is already paid to the government.
    if (live.some((e) => e.view.depositId !== null)) throw new AppError('TDS_ENTRY_IN_DEPOSIT');
    if (live.some((e) => !e.onInvoice) || (await held.hasLiveHeld(tdsCtx, sourceId))) throw new AppError('TDS_SOURCE_HAS_ENTRY');
  });
}

/**
 * The voucher behind a tax entry or a tax payment carries the same amounts as the record, so it is never edited or
 * reversed on its own. Voiding it is allowed (the record then reads as cancelled) unless the tax is already in a payment.
 */
registerVoucherChangeGuard(async (ctx, voucherId, action) => {
  const rows = await repo.listEntries(ctx.client, ctx.companyId, { voucherId });
  if (rows.length > 0) {
    if (action !== 'void') throw new AppError('TDS_VOUCHER_LINKED');
    await repo.lockCompany(ctx.client, ctx.companyId);
    const [entry] = await read.loadEntries(ctx as unknown as TdsCtx, await repo.listEntries(ctx.client, ctx.companyId, { voucherId }));
    if (entry?.view.depositId) throw new AppError('TDS_ENTRY_IN_DEPOSIT');
    return;
  }
  if (action !== 'void' && (await held.isHeldVoucher(ctx, voucherId))) throw new AppError('TDS_VOUCHER_LINKED');
  if (action !== 'void' && (await repo.listDeposits(ctx.client, ctx.companyId, { voucherId })).length > 0) throw new AppError('TDS_VOUCHER_LINKED');
});
