import { isPeriodAllowed, periodRange, quarterOfMonth, type Gstr1SummaryView, type Gstr3bHeads, type Gstr3bView, type GstReturnType, type SignOffFigures, type SignOffRow } from '@books/shared';
import { Decimal } from 'decimal.js';

import * as repo from './gst.periods.repository.js';
import { buildSnapshot, snapshotHash, type SnapshotBody } from './gst.periods.snapshot.js';
import * as settingsRepo from './gst.settings.repository.js';
import type { GstCtx } from './gst.types.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/** The GST figures a customer approves before the accountant files the return. Read-only. */

const PERIODS_OFFERED = 12;

/** Return periods that have ended, newest first. Empty for a company without a GST number. */
export async function endedPeriods(ctx: GstCtx, today: string): Promise<string[]> {
  const profile = await tenancyService.getCompanyTaxProfile(ctx.client, ctx.companyId);
  if (!profile.gstin || !profile.stateCode) return [];
  const quarterly = (await settingsRepo.findSettings(ctx.client, ctx.companyId, false))?.returnFrequency === 'quarterly';
  const periods: string[] = [];
  for (let back = 1; periods.length < PERIODS_OFFERED && back <= PERIODS_OFFERED * 3 + 3; back += 1) {
    const month = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1 - back, 1)).toISOString().slice(0, 7);
    const period = quarterly ? quarterOfMonth(month) : month;
    if (!periods.includes(period) && isPeriodAllowed(period, today) && periodRange(period).to < today) periods.push(period);
  }
  return periods;
}

const HEADS = ['igst', 'cgst', 'sgst', 'cess'] as const;
const total = (...heads: Gstr3bHeads[]): string => heads.flatMap((h) => HEADS.map((k) => h[k])).reduce((a, v) => a.plus(v), new Decimal(0)).toFixed(2);
const plus = (a: Gstr3bHeads, b: Gstr3bHeads): Gstr3bHeads => ({
  igst: new Decimal(a.igst).plus(b.igst).toFixed(2),
  cgst: new Decimal(a.cgst).plus(b.cgst).toFixed(2),
  sgst: new Decimal(a.sgst).plus(b.sgst).toFixed(2),
  cess: new Decimal(a.cess).plus(b.cess).toFixed(2),
});
const byHead = (h: Gstr3bHeads): SignOffRow[] => [...HEADS.map((k) => ({ key: k, amount: h[k] })), { key: 'total', amount: total(h), total: true }];

function figuresOf(s: SnapshotBody): SignOffFigures {
  if (s.returnType === 'gstr1') {
    const { totals } = s.summary as Gstr1SummaryView;
    return {
      highlights: [
        { key: 'taxableSales', amount: totals.taxable },
        { key: 'taxOnSales', amount: total(totals), total: true },
      ],
      sections: [{ key: 'taxOnSales', rows: byHead(totals) }],
    };
  }
  const { t31, t61 } = s.view as Gstr3bView;
  const due = plus(t61.liability.other, t61.liability.rcm);
  const pay = plus(t61.cashPayable.other, t61.cashPayable.rcm);
  return {
    highlights: [
      { key: 'taxableSales', amount: t31.a.taxable },
      { key: 'taxDue', amount: total(due) },
      { key: 'credit', amount: total(t61.credit) },
      { key: 'toPay', amount: t61.cashPayable.total, total: true },
    ],
    sections: [
      { key: 'taxDue', rows: byHead(due) },
      { key: 'credit', rows: byHead(t61.credit) },
      { key: 'toPay', rows: byHead(pay) },
    ],
  };
}

/** The return as the books stand now; once it is filed, as it was filed, so an approval cannot lapse afterwards. */
export async function returnFigures(ctx: GstCtx, returnType: GstReturnType, period: string): Promise<{ figures: SignOffFigures; facts: unknown }> {
  const row = await repo.find(ctx.client, ctx.companyId, returnType, period);
  const filed = row?.status === 'filed' && row.hasSnapshot ? ((await repo.readSnapshot(ctx.client, ctx.companyId, row.id)) as SnapshotBody) : null;
  const snapshot = filed ?? (await buildSnapshot(ctx, returnType, period));
  const figures = figuresOf(snapshot);
  // A stored snapshot comes back with its keys in another order, which must not count as a change.
  const { taxable, igst, cgst, sgst, cess } = snapshot.totals;
  return { figures, facts: { books: snapshotHash({ ...snapshot, totals: { taxable, igst, cgst, sgst, cess } }), figures } };
}
