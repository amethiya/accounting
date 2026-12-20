import { GST_FIRST_PERIOD, gstPeriod, periodRange, quarterOfMonth, } from '@books/shared';
import { gstPeriodInvalid } from './gst.errors.js';
import { dueOf, loadDueDays } from './gst.periods.service.js';
import * as repo from './gst.practice.repository.js';
import { todayIst } from './gst.rules.service.js';
import { AppError } from '../../common/errors.js';
import * as tenancyService from '../tenancy/tenancy.service.js';
export function buildCtx(input) {
    const { tenancy } = input;
    if (tenancy.scopeType !== 'ca_firm' || !tenancy.scopeId || tenancy.caFirmId !== tenancy.scopeId)
        throw new AppError('TENANCY_SCOPE_REQUIRED');
    return { client: input.client, userId: input.userId, firmId: tenancy.scopeId };
}
/** The default is the previous month: the return currently being filed. */
function defaultPeriod(today) {
    const y = Number(today.slice(0, 4));
    const m = Number(today.slice(5, 7));
    return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}
/** The period a client reports for the requested one: a quarterly client reports the quarter, a monthly client the month. */
function periodFor(requested, frequency) {
    const range = periodRange(requested);
    if (frequency === 'quarterly')
        return range.kind === 'quarter' ? requested : quarterOfMonth(requested);
    return range.kind === 'month' ? requested : range.months[range.months.length - 1];
}
export async function status(ctx, q) {
    const today = todayIst();
    const requested = q.period ?? defaultPeriod(today);
    if (!gstPeriod.safeParse(requested).success || periodRange(requested).months[0] < GST_FIRST_PERIOD)
        throw gstPeriodInvalid();
    const wide = await tenancyService.hasFirmWideReach(ctx.client, ctx.userId, ctx.firmId);
    const clients = await repo.listClients(ctx.client, { firmId: ctx.firmId, userId: ctx.userId, staffOnly: !wide });
    const wanted = new Set();
    for (const c of clients)
        wanted.add(periodFor(requested, c.frequency));
    const stored = await repo.listPeriods(ctx.client, clients.map((c) => c.companyId), [...wanted]);
    const days = await loadDueDays(ctx, periodRange(requested).to);
    const cell = (companyId, returnType, period) => {
        const hit = stored.find((s) => s.companyId === companyId && s.returnType === returnType && s.period === period);
        const st = hit?.status ?? 'open';
        const due = dueOf(returnType, period, st, days, today);
        return { status: st, filedOn: hit?.filedOn ?? null, due: due.date, overdue: due.overdue };
    };
    const all = clients.map((c) => {
        const registered = Boolean(c.gstin && c.stateCode);
        const period = periodFor(requested, c.frequency);
        return {
            company: { id: c.companyId, name: c.name, gstin: c.gstin, stateCode: c.stateCode },
            registered,
            frequency: c.frequency,
            period,
            gstr1: registered ? cell(c.companyId, 'gstr1', period) : null,
            gstr3b: registered ? cell(c.companyId, 'gstr3b', period) : null,
            lastActivityAt: c.lastActivityAt,
        };
    });
    const cells = (r) => [r.gstr1, r.gstr3b].filter((x) => x !== null);
    const summary = {
        clients: all.length,
        gstr1Filed: all.filter((r) => r.gstr1?.status === 'filed').length,
        gstr3bFiled: all.filter((r) => r.gstr3b?.status === 'filed').length,
        pending: all.filter((r) => cells(r).some((c) => c.status !== 'filed')).length,
        overdue: all.filter((r) => cells(r).some((c) => c.overdue)).length,
        notRegistered: all.filter((r) => !r.registered).length,
    };
    const needle = q.search?.toLowerCase();
    let rows = needle ? all.filter((r) => r.company.name.toLowerCase().includes(needle) || (r.company.gstin ?? '').toLowerCase().includes(needle)) : all;
    if (q.status) {
        const f = q.status;
        rows = rows.filter((r) => {
            const cs = cells(r);
            if (cs.length === 0)
                return false;
            if (f === 'pending')
                return cs.some((c) => c.status === 'open');
            if (f === 'prepared')
                return cs.some((c) => c.status === 'prepared');
            if (f === 'filed')
                return cs.every((c) => c.status === 'filed');
            return cs.some((c) => c.overdue);
        });
    }
    const start = (q.page - 1) * q.pageSize;
    return {
        data: rows.slice(start, start + q.pageSize),
        page: q.page,
        pageSize: q.pageSize,
        total: rows.length,
        totalPages: Math.max(1, Math.ceil(rows.length / q.pageSize)),
        summary,
    };
}
//# sourceMappingURL=gst.practice.service.js.map