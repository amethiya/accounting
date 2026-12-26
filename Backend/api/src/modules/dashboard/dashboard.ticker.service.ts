import type { TickerItem, TickerView } from '@books/shared';
import { Decimal } from 'decimal.js';

import { canSeeTile } from './dashboard.access.js';
import { gstReturnDue } from './dashboard.gst.service.js';
import { lowStockFigure, overdueFigure } from './dashboard.insights.service.js';
import { addDays, todayInKolkata } from './dashboard.period.js';
import { cashBankFigure } from './dashboard.service.js';
import type { DashboardCaller, DashboardCtx } from './dashboard.types.js';
import * as settingsService from '../settings/settings.service.js';
import * as tds from '../tds/tds.read.service.js';

/**
 * T-6709 - the ticker. Owns no tables and works nothing out: each item is the figure of its own dashboard tile, under
 * the same permission. What the person may not see, and what has nothing to say, is left out.
 */
const SOON_DAYS = 7;

const item = (key: TickerItem['key'], over: Partial<TickerItem>): TickerItem => ({ key, amount: null, count: null, date: null, state: 'plain', ...over });

export async function ticker(ctx: DashboardCtx, caller: DashboardCaller): Promise<TickerView> {
  if (!(await settingsService.isFeatureEnabled(ctx.client, ctx.companyId, 'ticker'))) return { enabled: false, items: [] };
  const today = todayInKolkata();
  const dueState = (date: string): TickerItem['state'] => (date < today ? 'late' : date <= addDays(today, SOON_DAYS) ? 'soon' : 'plain');
  const items: TickerItem[] = [];

  if (canSeeTile(caller, 'cashBank')) {
    const f = await cashBankFigure(ctx, today);
    // A credit balance is money the company does not have: an overdrawn account.
    const signed = (b: { amount: string; side: 'dr' | 'cr' }) => ({ amount: b.side === 'cr' ? `-${b.amount}` : b.amount, state: b.side === 'cr' ? ('late' as const) : ('plain' as const) });
    items.push(item('cash', signed(f.cash)), item('bank', signed(f.bank)));
  }
  for (const [tile, side] of [['overdueReceivables', 'receivable'], ['overduePayables', 'payable']] as const) {
    if (!canSeeTile(caller, tile)) continue;
    const f = await overdueFigure(ctx, side, today);
    if (f.count > 0) items.push(item(tile, { ...f, state: 'late' }));
  }
  if (caller.permissions.has('gst.view')) {
    const due = await gstReturnDue(ctx);
    if (due) items.push(item('gstDue', { date: due, state: dueState(due) }));
  }
  if (caller.permissions.has('tds.view') && ctx.via) {
    const owed = await tds.owedNow({ ...ctx, via: ctx.via, permissions: caller.permissions });
    const dates = owed.flatMap((o) => (o.payBy ? [o.payBy] : [])).sort();
    if (dates[0]) items.push(item('tdsDue', { amount: owed.reduce((a, o) => a.plus(o.owed), new Decimal(0)).toFixed(2), date: dates[0], state: dueState(dates[0]) }));
  }
  if (canSeeTile(caller, 'lowStock')) {
    const f = await lowStockFigure(ctx);
    if (f && f.count > 0) items.push(item('lowStock', { count: f.count, state: 'soon' }));
  }
  return { enabled: true, items };
}
