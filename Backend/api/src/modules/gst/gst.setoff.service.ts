import {
  GSTR3B_HEADS,
  periodLabel,
  periodRange,
  type CreateGstVoucherBody,
  type GstVoucherDraftResponse,
  type Gstr3bView,
  type LedgerDefaultKey,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import { buildGstr3bWorking } from './gst.gstr3b.service.js';
import * as periods from './gst.periods.repository.js';
import type { GstCtx } from './gst.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import * as accountingService from '../accounting/accounting.service.js';
import type { VoucherInput, VoucherLineInput } from '../accounting/accounting.types.js';
import { recordOn } from '../audit/audit.service.js';
import * as mastersService from '../masters/masters.service.js';

/**
 * T-1909 - GST set-off journal and tax payment voucher, created as DRAFTS from the GSTR-3B working (Q-GST-19 A). Nothing is
 * posted here: the draft goes through the normal voucher screens and review. The only writer of vouchers is the accounting
 * service; this module builds the lines and remembers the voucher on the period row (one active voucher per kind per period).
 */

const ZERO = new Decimal(0);
type Head = (typeof GSTR3B_HEADS)[number];

const KEYS = {
  output: { igst: 'output_igst', cgst: 'output_cgst', sgst: 'output_sgst', cess: 'output_cess' },
  rcm: { igst: 'rcm_igst_payable', cgst: 'rcm_cgst_payable', sgst: 'rcm_sgst_payable', cess: 'rcm_cess_payable' },
  input: { igst: 'input_igst', cgst: 'input_cgst', sgst: 'input_sgst', cess: 'input_cess' },
} as const satisfies Record<string, Record<Head, LedgerDefaultKey>>;

const positive = (v: string): Decimal => {
  const d = new Decimal(v);
  return d.gt(0) ? d : ZERO;
};

interface Planned {
  key: LedgerDefaultKey;
  debit: Decimal;
  credit: Decimal;
}

/** D1: the set-off journal lines, keyed by ledger default. Zero lines are omitted. Pure. */
export function planSetoffLines(t61: Gstr3bView['t61']): Planned[] {
  const lines: Planned[] = [];
  for (const head of GSTR3B_HEADS) {
    lines.push({ key: KEYS.output[head], debit: positive(t61.liability.other[head]), credit: ZERO });
    lines.push({ key: KEYS.rcm[head], debit: positive(t61.liability.rcm[head]), credit: ZERO });
  }
  for (const head of GSTR3B_HEADS) {
    const utilised = t61.utilisation.filter((u) => u.from === head).reduce((a, u) => a.plus(positive(u.amount)), ZERO);
    lines.push({ key: KEYS.input[head], debit: ZERO, credit: utilised });
  }
  lines.push({ key: 'gst_cash_payable', debit: ZERO, credit: positive(t61.cashPayable.total) });
  return lines.filter((l) => l.debit.gt(0) || l.credit.gt(0));
}

function assertBalanced(lines: { debit: Decimal; credit: Decimal }[]): void {
  const dr = lines.reduce((a, l) => a.plus(l.debit), ZERO);
  const cr = lines.reduce((a, l) => a.plus(l.credit), ZERO);
  // Balanced by construction (liability = utilised + cash); anything else is a programming error, never a user error.
  if (!dr.eq(cr)) throw new Error(`GST set-off journal is out of balance (Dr ${dr.toFixed(2)}, Cr ${cr.toFixed(2)}).`);
}

export async function createGstVoucherDraft(
  ctx: GstCtx,
  permissions: ReadonlySet<string>,
  period: string,
  body: CreateGstVoucherBody,
): Promise<GstVoucherDraftResponse> {
  // D5: creating a voucher is an accounting act; the route already proved `gst.create`.
  if (!permissions.has('accounting.create')) throw new AppError('GST_SETOFF_ACCOUNTING_PERMISSION');

  const view = await buildGstr3bWorking(ctx, period); // validates the period and the registration; computed fresh
  const range = periodRange(period);
  const acctx = { client: ctx.client, companyId: ctx.companyId, actor: ctx.actor };

  // D3: one active voucher per kind per period. The period row is locked for the rest of the transaction.
  let row = await periods.find(ctx.client, ctx.companyId, 'gstr3b', period, true);
  if (!row) {
    await periods.insert(ctx.client, ctx.companyId, 'gstr3b', period, {
      status: 'open', snapshot: null, snapshotHash: null, preparedAt: null, preparedBy: null, filedAt: null, filedBy: null, filedOn: null, arn: null, note: null,
    });
    row = await periods.find(ctx.client, ctx.companyId, 'gstr3b', period, true);
  }
  if (!row) throw new Error('GST return period row could not be created.');
  const existingId = body.kind === 'setoff' ? row.setoffVoucherId : row.paymentVoucherId;
  if (existingId) {
    const [ref] = await accountingService.getVoucherRefs(ctx.client, ctx.companyId, [existingId]);
    if (ref && ref.status !== 'discarded' && ref.status !== 'voided') throw new AppError('GST_SETOFF_EXISTS', { voucherId: existingId, status: ref.status });
  }

  const cashTotal = positive(view.t61.cashPayable.total);
  const label = periodLabel(period, 'en'); // no company language setting exists yet, so the narration is English
  let input: VoucherInput;
  let names: Map<string, string>;

  if (body.kind === 'setoff') {
    const plan = planSetoffLines(view.t61);
    if (plan.length === 0) throw new AppError('GST_SETOFF_NOTHING');
    assertBalanced(plan);
    const refs = await accountingService.resolveLedgerDefaults(acctx, [...new Set(plan.map((l) => l.key))]); // a write: provisioning allowed
    names = new Map(Object.values(refs).map((r) => [r.id, r.name]));
    const lines: VoucherLineInput[] = plan.map((l) => ({ ledgerId: refs[l.key].id, debit: l.debit.toFixed(2), credit: l.credit.toFixed(2) }));
    input = { type: 'journal', date: body.date ?? range.to, narration: `GST set-off for ${label} (GSTR-3B)`, reference: `GSTR3B-${period}`, lines };
  } else {
    const amount = body.amount !== undefined ? new Decimal(body.amount) : cashTotal;
    if (!amount.gt(0)) throw new AppError('GST_SETOFF_NOTHING');
    const bank = (await mastersService.listCashBankLedgers(ctx.client, ctx.companyId)).find((l) => l.id === body.bankLedgerId);
    if (!bank) throw new AppError('GST_SETOFF_BANK_LEDGER_INVALID');
    const refs = await accountingService.resolveLedgerDefaults(acctx, ['gst_cash_payable']);
    const payable = refs.gst_cash_payable;
    names = new Map([[payable.id, payable.name], [bank.id, bank.name]]);
    const fixed = amount.toFixed(2);
    input = {
      type: 'payment',
      date: body.date!,
      narration: `GST paid for ${label}`,
      reference: body.challanNumber ?? null,
      lines: [
        { ledgerId: payable.id, debit: fixed, credit: '0.00' },
        { ledgerId: bank.id, debit: '0.00', credit: fixed },
      ],
    };
  }

  // AC5/D1: a locked period or closed FY must reject up front (drafts skip this check); errors pass through unchanged.
  await accountingService.assertDocumentDate(acctx, input.date, { dryRun: true });
  const voucher = await accountingService.createDraftVoucher(acctx, input);
  await periods.setVoucherRef(ctx.client, ctx.companyId, row.id, body.kind, voucher.id);
  await recordOn(
    ctx.client,
    {
      action: AUDIT_ACTIONS.GST_SETOFF_DRAFTED,
      scopeType: 'company',
      scopeId: ctx.companyId,
      companyId: ctx.companyId,
      entityType: 'gst_return_period',
      entityId: row.id,
      summary: { period, kind: body.kind, voucherId: voucher.id, cashTotal: cashTotal.toFixed(2) },
    },
    ctx.actor,
  );

  // D4: never block on a books difference, but tell the caller about it.
  const differs = view.booksCheck.some((r) => (r.line === 'output' || r.line === 'input') && !new Decimal(r.difference).isZero());
  return {
    voucherId: voucher.id,
    kind: body.kind,
    status: 'draft',
    lines: voucher.lines.map((l) => ({ ledgerId: l.ledgerId, ledgerName: names.get(l.ledgerId) ?? '', debit: l.debit, credit: l.credit })),
    warnings: differs ? ['books_check_difference'] : [],
  };
}
