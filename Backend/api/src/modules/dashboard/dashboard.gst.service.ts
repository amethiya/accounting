import { quarterOfMonth, type BusinessGstSnapshotView, type Gstr3bHeads } from '@books/shared';
import { Decimal } from 'decimal.js';

import { todayInKolkata } from './dashboard.period.js';
import type { DashboardCtx } from './dashboard.types.js';
import * as gstr3b from '../gst/gst.gstr3b.service.js';
import * as gstPeriods from '../gst/gst.periods.service.js';
import * as gstSettings from '../gst/gst.settings.service.js';
import type { GstCtx } from '../gst/gst.types.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * T-2702 D4 (Q-DASH-07) - a read-only snapshot of the existing GSTR-3B working for the return being filed now.
 * Isolated in this one file: removing the GST tile is this file plus its route. No filing, no reminders, no new
 * GST rules (further GST features are Phase 2). Reads only `buildGstr3bWorking`, the return-period read and the
 * GST settings.
 */

/** The return currently being filed: the previous month, or its quarter for a quarterly filer (same default as the practice GST board). */
function periodToFile(today: string, frequency: 'monthly' | 'quarterly'): string {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  const previous = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
  return frequency === 'quarterly' ? quarterOfMonth(previous) : previous;
}

const sum = (h: Gstr3bHeads) => ({
  ...h,
  total: new Decimal(h.igst).plus(h.cgst).plus(h.sgst).plus(h.cess).toFixed(2),
});

function gstCtxOf(ctx: DashboardCtx): GstCtx {
  return { client: ctx.client, companyId: ctx.companyId, actor: { userId: ctx.actor.userId, ip: ctx.actor.ip ?? '', requestId: ctx.actor.requestId ?? '' } };
}

/** T-6709: the last day of the GSTR-3B being filed now; null when it is filed, or the company has no GSTIN. */
export async function gstReturnDue(ctx: DashboardCtx): Promise<string | null> {
  const profile = await tenancyService.getCompanyTaxProfile(ctx.client, ctx.companyId);
  if (!profile.gstin || !profile.stateCode) return null;
  const gstCtx = gstCtxOf(ctx);
  const { returnFrequency } = await gstSettings.readSettings(gstCtx);
  const period = await gstPeriods.getPeriod(gstCtx, 'gstr3b', periodToFile(todayInKolkata(), returnFrequency));
  return period.status === 'filed' ? null : period.due.date;
}

export async function businessGst(ctx: DashboardCtx): Promise<BusinessGstSnapshotView> {
  const profile = await tenancyService.getCompanyTaxProfile(ctx.client, ctx.companyId);
  if (!profile.gstin || !profile.stateCode) return { registered: false };

  const gstCtx = gstCtxOf(ctx);
  const frequency = (await gstSettings.readSettings(gstCtx)).returnFrequency;
  const period = periodToFile(todayInKolkata(), frequency);
  const [working, gstr1, gstr3bPeriod] = await Promise.all([
    gstr3b.buildGstr3bWorking(gstCtx, period),
    gstPeriods.getPeriod(gstCtx, 'gstr1', period),
    gstPeriods.getPeriod(gstCtx, 'gstr3b', period),
  ]);

  // Output tax: 3.1 (a)+(b) outward liability (= 6.1 "other than reverse charge") plus 3.1.1 (always zero until e-commerce 9(5) lands).
  const out = working.t61.liability.other;
  const e = working.t311;
  const outputTax = sum({
    igst: new Decimal(out.igst).plus(e.igst).toFixed(2),
    cgst: new Decimal(out.cgst).plus(e.cgst).toFixed(2),
    sgst: new Decimal(out.sgst).plus(e.sgst).toFixed(2),
    cess: new Decimal(out.cess).plus(e.cess).toFixed(2),
  });

  return {
    registered: true,
    period,
    periodLabel: gstr3bPeriod.label,
    frequency,
    outputTax,
    itcAvailable: sum(working.t4.c),
    cashPayable: working.t61.cashPayable.total,
    returns: { gstr1: gstr1.status, gstr3b: gstr3bPeriod.status, dueDate3b: gstr3bPeriod.due.date, overdue3b: gstr3bPeriod.due.overdue },
    generatedAt: new Date().toISOString(),
  };
}
