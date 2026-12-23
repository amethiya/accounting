import { quarterOfMonth } from '@books/shared';

import { listForPeriods } from './gst.periods.repository.js';
import { findSettings } from './gst.settings.repository.js';
import { registerYearEndCheck } from '../accounting/accounting.year-end.checks.js';
import { getCompanyTaxProfile } from '../tenancy/tenancy.service.js';

/** T-2003: months (or quarters) of the year without both GSTR-1 and GSTR-3B marked filed. No GSTIN, no check. */
registerYearEndCheck({
  key: 'gst',
  module: 'gst',
  async run(ctx, fy) {
    if (!(await getCompanyTaxProfile(ctx.client, ctx.companyId)).gstin) return [];
    const quarterly = (await findSettings(ctx.client, ctx.companyId))?.returnFrequency === 'quarterly';
    const [y, m] = fy.startDate.split('-').map(Number) as [number, number];
    const months = Array.from({ length: 12 }, (_, i) => `${y + Math.floor((m - 1 + i) / 12)}-${String(((m - 1 + i) % 12) + 1).padStart(2, '0')}`);
    const periods = quarterly ? [...new Set(months.map(quarterOfMonth))] : months;
    const rows = await listForPeriods(ctx.client, ctx.companyId, periods);
    const filed = (period: string, type: string): boolean => rows.some((r) => r.period === period && r.returnType === type && r.status === 'filed');
    const open = periods.filter((p) => !filed(p, 'gstr1') || !filed(p, 'gstr3b'));
    if (open.length === 0) return [];
    return [{ code: 'gst_periods_open', severity: 'warning', module: 'gst', count: open.length, amount: null, link: { to: 'module_list', params: { route: '/gst' } } }];
  },
});
