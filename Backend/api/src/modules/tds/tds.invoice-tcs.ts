import { tdsPayeeClassOf, tdsTaxOn } from '@books/shared';
import { randomUUID } from 'node:crypto';

import * as read from './tds.read.service.js';
import * as repo from './tds.repository.js';
import type { TdsCtx } from './tds.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { recordOn } from '../audit/audit.service.js';
import * as masters from '../masters/masters.service.js';
import { registerInvoiceTcs } from '../sales/sales.tcs.js';

/**
 * T-6707: TCS charged on the sales invoice. The invoice's own voucher credits TCS Payable, and one entry in the register
 * points at that voucher, so deposits, the quarterly working and the "still to record" list all count it once.
 */
async function party(ctx: TdsCtx, customerId: string): Promise<masters.PartyTaxIdentity> {
  const [found] = await masters.getPartyTaxIdentities(ctx.client, ctx.companyId, [customerId]);
  if (!found) throw new AppError('TDS_PARTY_INVALID');
  return found;
}

registerInvoiceTcs({
  async options(ctx, { customerId, date }) {
    const { pan } = await party(ctx, customerId);
    const payee = tdsPayeeClassOf(pan);
    const usual = (await repo.listPartySections(ctx.client, ctx.companyId, 'tcs')).get(customerId);
    return [...(await read.sectionsOn(ctx, date)).values()]
      .filter((s) => s.kind === 'tcs' && (s.payeeClass === 'any' || payee === null || s.payeeClass === payee))
      .map((s) => ({ code: s.code, name: s.name, ...read.rateFor(s, pan), usual: s.code === usual }))
      .map(({ reason, ...s }) => ({ ...s, noPan: reason === 'no_pan' }))
      .sort((a, b) => Number(b.usual) - Number(a.usual) || a.code.localeCompare(b.code));
  },

  async work(ctx, { customerId, date, sectionCode, base }) {
    const section = (await read.sectionsOn(ctx, date)).get(sectionCode);
    if (!section || section.kind !== 'tcs') throw new AppError('TDS_SECTION_INVALID');
    const { pan } = await party(ctx, customerId);
    const payee = tdsPayeeClassOf(pan);
    if (section.payeeClass !== 'any' && payee !== null && payee !== section.payeeClass) throw new AppError('TDS_SECTION_PAYEE_MISMATCH');
    const { rate } = read.rateFor(section, pan);
    const amount = tdsTaxOn(base, rate);
    if (Number(amount) <= 0) throw new AppError('TDS_TAX_ZERO');
    return { sectionCode, rate, base, amount };
  },

  async record(ctx, invoice) {
    await repo.lockCompany(ctx.client, ctx.companyId);
    const customer = await party(ctx, invoice.customerId);
    const id = randomUUID();
    const pan = tdsPayeeClassOf(customer.pan) === null ? null : customer.pan;
    await repo.insertEntry(ctx.client, ctx.companyId, ctx.actor.userId, {
      id,
      kind: 'tcs',
      partyId: customer.partyId,
      partyName: customer.name,
      pan,
      sectionCode: invoice.sectionCode,
      sourceType: 'sales_invoice',
      sourceId: invoice.id,
      sourceNumber: invoice.number,
      deductionDate: invoice.date,
      base: invoice.base,
      rate: invoice.rate,
      rateReason: pan === null ? 'no_pan' : 'standard',
      certificateNumber: null,
      tax: invoice.amount,
      note: null,
      voucherId: invoice.voucherId,
      // An invoice posts once, so it can stand as its entry's reference.
      clientRef: invoice.id,
    });
    await repo.deleteExclusion(ctx.client, ctx.companyId, 'tcs', 'sales_invoice', invoice.id);
    await recordOn(
      ctx.client,
      {
        action: AUDIT_ACTIONS.TDS_ENTRY_RECORDED,
        scopeType: 'company',
        scopeId: ctx.companyId,
        companyId: ctx.companyId,
        entityType: 'tds_entry',
        entityId: id,
        summary: { kind: 'tcs', partyId: customer.partyId, sectionCode: invoice.sectionCode, base: invoice.base, rate: invoice.rate, tax: invoice.amount, voucherId: invoice.voucherId, posted: true },
      },
      ctx.actor,
    );
  },
});
