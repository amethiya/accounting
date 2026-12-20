import { periodRange, type Gstr3bView } from '@books/shared';
import { Decimal } from 'decimal.js';

import { buildBooksCheck } from './gst.books-check.js';
import { buildGstr1Working } from './gst.gstr1.working.js';
import { computeGstr3b, zeroHeads, type Heads, type ItcFigures } from './gst.gstr3b.compute.js';
import { getItcForPeriod } from './gst.itc-match.service.js';
import { computeChecks } from './gst.readiness.service.js';
import { assertGstRegistered, assertValidPeriod } from './gst.settings.service.js';
import type { GstCtx } from './gst.types.js';
import * as expensesGst from '../expenses/expenses.gst.service.js';
import * as purchaseGst from '../purchase/purchase.gst.service.js';

/**
 * T-1907 D8 - the one place a GSTR-3B working is built (per request, nothing cached). The view, the workbook, the PDF
 * and later the snapshot (T-1908) and the set-off entries (T-1909) all call `buildGstr3bWorking`. Read-only.
 * The ITC for a quarter is the sum of its months, because the 2B upload and the match are monthly.
 */

const heads = (h: { igst: string; cgst: string; sgst: string; cess: string }): Heads => ({
  igst: new Decimal(h.igst),
  cgst: new Decimal(h.cgst),
  sgst: new Decimal(h.sgst),
  cess: new Decimal(h.cess),
});
const plus = (a: Heads, b: Heads): Heads => ({ igst: a.igst.plus(b.igst), cgst: a.cgst.plus(b.cgst), sgst: a.sgst.plus(b.sgst), cess: a.cess.plus(b.cess) });

async function itcForMonths(ctx: GstCtx, months: string[]): Promise<ItcFigures & { basis: Gstr3bView['basis'] }> {
  let claimable = zeroHeads();
  let deferred = zeroHeads();
  let blocked = zeroHeads();
  let past = zeroHeads();
  let deferredCount = 0;
  let pastCount = 0;
  let fallback = false;
  let basis: Gstr3bView['basis'] = 'matched_2b';
  for (const month of months) {
    const r = await getItcForPeriod(ctx, month);
    basis = r.basis;
    fallback = fallback || r.fallback;
    claimable = plus(claimable, heads(r.claimable));
    deferred = plus(deferred, heads(r.deferred));
    blocked = plus(blocked, heads(r.blockedAndReversal));
    past = plus(past, heads(r.pastDeadline));
    deferredCount += r.deferredDocuments.length;
    pastCount += r.pastDeadlineCount;
  }
  return { claimable, deferred, deferredCount, blockedAndReversal: blocked, pastDeadline: past, pastDeadlineCount: pastCount, fallback, basis };
}

export async function buildGstr3bWorking(ctx: GstCtx, period: string): Promise<Gstr3bView> {
  assertValidPeriod(period);
  const company = await assertGstRegistered(ctx);
  const range = periodRange(period);
  const c = { client: ctx.client, companyId: ctx.companyId };

  const { source, working } = await buildGstr1Working(ctx, period);
  const [purchase, expenses, itc] = await Promise.all([
    purchaseGst.listInwardDocuments(c, range),
    expensesGst.listInwardDocuments(c, range),
    itcForMonths(ctx, range.months),
  ]);
  const core = computeGstr3b({ gstr1: working, inward: [...purchase, ...expenses], classifications: source.input.classifications, itc });
  const booksCheck = await buildBooksCheck(ctx, range, core);
  const checks = computeChecks(source, working).map(({ code, severity, count }) => ({ code, severity, count }));

  const { booksEligibleForward: _unused, ...rest } = core;
  void _unused;
  return {
    period,
    range: { from: range.from, to: range.to },
    company: { gstin: company.gstin, legalName: company.name, stateCode: company.stateCode },
    basis: itc.basis,
    ...rest,
    booksCheck,
    checks,
    generatedAt: new Date().toISOString(),
  };
}
