import {
  GSTR3B_HEADS,
  type GstPaymentRegisterQuery,
  type GstPaymentRegisterResponse,
  type GstPaymentRow,
  type ItcRegisterQuery,
  type ItcRegisterResponse,
  type LedgerDefaultKey,
  type RcmRegisterQuery,
  type RcmRegisterResponse,
  type ReportKey,
  type ReportMeta,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import * as accountingReports from '../accounting/accounting.reports.service.js';
import * as accounting from '../accounting/accounting.service.js';
import type { AccountingCtx } from '../accounting/accounting.types.js';
import * as expensesGst from '../expenses/expenses.gst.service.js';
import * as purchaseGst from '../purchase/purchase.gst.service.js';
import type { InwardDocument, InwardLine } from '../purchase/purchase.gst.service.js';

/**
 * T-6705 - reverse charge, input credit and GST payment registers. Every figure is the snapshot a posted document or
 * voucher already carries; tax is never worked out again here. Read-only.
 */
const ZERO = new Decimal(0);
const metaOf = (key: ReportKey, q: { dateFrom: string; dateTo: string }): ReportMeta => ({
  key,
  generatedAt: new Date().toISOString(),
  range: { from: q.dateFrom, to: q.dateTo },
  currency: 'INR',
  warnings: [],
});

const AMOUNTS = ['taxable', 'igst', 'cgst', 'sgst', 'cess', 'tax'] as const;
type Amounts = Record<(typeof AMOUNTS)[number], string>;

/** Adds the lines up; a debit note counts below zero. */
function amountsOf(lines: InwardLine[], sign: number): Amounts {
  const add = (pick: (l: InwardLine) => Decimal.Value): Decimal => lines.reduce((s, l) => s.plus(pick(l)), ZERO).times(sign);
  const heads = { igst: add((l) => l.igst), cgst: add((l) => l.cgst), sgst: add((l) => l.sgst), cess: add((l) => l.cess) };
  const tax = heads.igst.plus(heads.cgst).plus(heads.sgst).plus(heads.cess);
  return { taxable: add((l) => l.taxable).toFixed(2), igst: heads.igst.toFixed(2), cgst: heads.cgst.toFixed(2), sgst: heads.sgst.toFixed(2), cess: heads.cess.toFixed(2), tax: tax.toFixed(2) };
}
const taxOf = (l: InwardLine): Decimal => new Decimal(l.igst).plus(l.cgst).plus(l.sgst).plus(l.cess);
const signOf = (d: InwardDocument): number => (d.documentType === 'debit_note' ? -1 : 1);

export function totalsOf<K extends string>(rows: readonly Record<K, string>[], keys: readonly K[]): Record<K, string> {
  return Object.fromEntries(keys.map((k) => [k, rows.reduce((s, r) => s.plus(r[k]), ZERO).toFixed(2)])) as Record<K, string>;
}

async function inwardOf(ctx: AccountingCtx, q: { dateFrom: string; dateTo: string }): Promise<InwardDocument[]> {
  const db = { client: ctx.client, companyId: ctx.companyId };
  const range = { from: q.dateFrom, to: q.dateTo };
  const docs = [...(await purchaseGst.listInwardDocuments(db, range)), ...(await expensesGst.listInwardDocuments(db, range))];
  return docs.sort((a, b) => a.date.localeCompare(b.date) || (a.number ?? '').localeCompare(b.number ?? '', 'en', { numeric: true }) || a.id.localeCompare(b.id));
}
const headOf = (d: InwardDocument) => ({
  documentType: d.documentType,
  documentId: d.id,
  number: d.number,
  date: d.date,
  supplierName: d.supplierName,
  supplierGstin: d.supplierGstin,
  supplierBillNumber: d.supplierBillNumber,
});

export async function rcmRegister(ctx: AccountingCtx, q: RcmRegisterQuery): Promise<RcmRegisterResponse> {
  const rows = (await inwardOf(ctx, q)).flatMap((d) => {
    const lines = d.lines.filter((l) => l.reverseCharge);
    if (lines.length === 0) return [];
    const credit = lines.filter((l) => l.itcEligibility === 'eligible').reduce((s, l) => s.plus(l.itcAmount), ZERO);
    return [{ ...headOf(d), ...amountsOf(lines, signOf(d)), credit: credit.times(signOf(d)).toFixed(2) }];
  });
  return { meta: metaOf('rcm_register', q), rows, totals: totalsOf(rows, [...AMOUNTS, 'credit'] as const) };
}

export async function itcRegister(ctx: AccountingCtx, q: ItcRegisterQuery): Promise<ItcRegisterResponse> {
  const rows = (await inwardOf(ctx, q)).flatMap((d) => {
    const lines = d.lines.filter((l) => taxOf(l).gt(0));
    if (lines.length === 0) return [];
    let taken = ZERO;
    let blocked = ZERO;
    let reversed = ZERO;
    for (const l of lines) {
      const tax = taxOf(l);
      // What a line's snapshot did not allow as credit was added to the cost: it is blocked, whatever the line is called.
      const allowed = l.itcEligibility === 'eligible' ? Decimal.min(l.itcAmount, tax) : ZERO;
      taken = taken.plus(allowed);
      if (l.itcEligibility === 'reversal') reversed = reversed.plus(tax);
      else blocked = blocked.plus(tax.minus(allowed));
    }
    const sign = signOf(d);
    const row = {
      ...headOf(d),
      ...amountsOf(lines, sign),
      taken: taken.times(sign).toFixed(2),
      blocked: blocked.times(sign).toFixed(2),
      reversed: reversed.times(sign).toFixed(2),
      reverseCharge: lines.some((l) => l.reverseCharge),
    };
    if (q.credit === 'taken' && taken.isZero()) return [];
    if (q.credit === 'not_taken' && blocked.isZero() && reversed.isZero()) return [];
    if (q.credit === 'reverse_charge' && !row.reverseCharge) return [];
    return [row];
  });
  return { meta: metaOf('itc_register', q), rows, totals: totalsOf(rows, [...AMOUNTS, 'taken', 'blocked', 'reversed'] as const) };
}

const INPUT_KEYS = GSTR3B_HEADS.map((h) => `input_${h}` as const) satisfies LedgerDefaultKey[];

export async function gstPaymentRegister(ctx: AccountingCtx, q: GstPaymentRegisterQuery): Promise<GstPaymentRegisterResponse> {
  const refs = await accounting.peekLedgerDefaults(ctx, ['gst_cash_payable', ...INPUT_KEYS]);
  const payable = refs.gst_cash_payable;
  const empty: GstPaymentRegisterResponse = { meta: metaOf('gst_payment_register', q), opening: '0.00', rows: [], totals: { creditUsed: '0.00', due: '0.00', paid: '0.00' }, closing: '0.00' };
  if (!payable) return empty;
  const inputIds = new Set(INPUT_KEYS.flatMap((k) => (refs[k] ? [refs[k].id] : [])));
  /** What is owed to the government is a credit balance. */
  const owed = (b: { amount: string; side: 'dr' | 'cr' }): string => new Decimal(b.amount).times(b.side === 'cr' ? 1 : -1).toFixed(2);

  const rows: GstPaymentRow[] = [];
  let opening = '0.00';
  let closing = '0.00';
  for (let page = 1; ; page += 1) {
    const statement = await accountingReports.ledgerStatement(ctx, payable.id, { dateFrom: q.dateFrom, dateTo: q.dateTo, page, pageSize: 200 });
    opening = owed(statement.opening);
    closing = owed(statement.closing);
    for (const r of statement.data) {
      const voucher = await accounting.getVoucher(ctx, r.voucherId);
      const due = new Decimal(r.credit).gt(0);
      const credit = due ? voucher.lines.filter((l) => inputIds.has(l.ledgerId)).reduce((s, l) => s.plus(l.credit), ZERO) : ZERO;
      rows.push({
        voucherId: r.voucherId,
        date: r.date,
        number: r.number,
        kind: due ? 'due' : 'paid',
        reference: voucher.reference,
        narration: r.narration,
        creditUsed: credit.toFixed(2),
        due: r.credit,
        paid: r.debit,
        balance: owed(r.balance),
      });
    }
    if (page * 200 >= statement.total) break;
  }
  return { ...empty, opening, rows, totals: totalsOf(rows, ['creditUsed', 'due', 'paid'] as const), closing };
}
