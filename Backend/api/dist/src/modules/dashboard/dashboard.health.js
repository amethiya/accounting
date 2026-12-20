import { PRACTICE_DASHBOARD_GST_DUE_SOON_DAYS } from '@books/shared';
const addDays = (iso, days) => {
    const d = new Date(`${iso}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
};
export function assessClient(i) {
    const unfiled = i.returns.filter((r) => r.status !== 'filed');
    const soonEnd = addDays(i.today, PRACTICE_DASHBOARD_GST_DUE_SOON_DAYS);
    const attention = [];
    const watch = [];
    if (i.overSla > 0)
        attention.push('over_sla');
    if ((i.overdueRequests ?? 0) > 0)
        attention.push('overdue_requests');
    if (unfiled.some((r) => r.overdue))
        attention.push('gst_overdue');
    if (i.submitted > 0)
        watch.push('pending_review');
    if ((i.openRequests ?? 0) > 0)
        watch.push('open_requests');
    if (unfiled.some((r) => !r.overdue && r.due >= i.today && r.due <= soonEnd))
        watch.push('gst_due_soon');
    if (attention.length > 0)
        return { health: 'attention', reasons: [...attention, ...watch] };
    if (watch.length > 0)
        return { health: 'watch', reasons: watch };
    return { health: 'ok', reasons: [] };
}
const RANK = { attention: 0, watch: 1, ok: 2 };
/** attention -> watch -> ok, then the oldest waiting submission first, then name. */
export function compareClients(a, b) {
    if (RANK[a.health] !== RANK[b.health])
        return RANK[a.health] - RANK[b.health];
    if (a.oldestSubmittedAt !== b.oldestSubmittedAt) {
        if (a.oldestSubmittedAt === null)
            return 1;
        if (b.oldestSubmittedAt === null)
            return -1;
        return a.oldestSubmittedAt < b.oldestSubmittedAt ? -1 : 1;
    }
    return a.name.localeCompare(b.name);
}
//# sourceMappingURL=dashboard.health.js.map