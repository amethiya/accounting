import * as repo from './platform-analytics.repository.js';
const TOP_PARTNERS = 10;
const WINDOWS = {
    '30d': { granularity: 'day', count: 30 },
    '90d': { granularity: 'day', count: 90 },
    '12m': { granularity: 'month', count: 12 },
};
export async function getOverview(client, scope) {
    const platform = scope.kind === 'platform';
    const [partners, caFirms, companies, users, top] = await Promise.all([
        platform ? repo.partnerCounts(client) : Promise.resolve(null),
        repo.caFirmCounts(client, scope.partnerId),
        repo.companyCounts(client, scope.partnerId),
        repo.userCounts(client, scope.partnerId),
        platform ? repo.topPartners(client, TOP_PARTNERS) : Promise.resolve(null),
    ]);
    return {
        scope: scope.kind,
        partners,
        caFirms,
        companies: { ...companies, direct: companies.total - companies.withFirm },
        users,
        topPartners: top,
        generatedAt: new Date().toISOString(),
    };
}
export async function getTrends(client, scope, window, includeActivity) {
    const { granularity, count } = WINDOWS[window];
    const b = await repo.buckets(client, granularity, count);
    const fill = async (kind) => {
        const sparse = await repo.series(client, kind, granularity, b.start, scope.partnerId);
        return b.labels.map((l) => sparse.get(l) ?? 0);
    };
    // Sequential on one connection: a pg client runs one query at a time.
    const newCompanies = await fill('newCompanies');
    const newCaFirms = await fill('newCaFirms');
    const newUsers = await fill('newUsers');
    const signIns = includeActivity ? await fill('signIns') : null;
    const activeUsers = includeActivity ? await fill('activeUsers') : null;
    const events = includeActivity ? await fill('events') : null;
    return { window, granularity, buckets: b.labels, newCompanies, newCaFirms, newUsers, signIns, activeUsers, events, generatedAt: new Date().toISOString() };
}
//# sourceMappingURL=platform-analytics.service.js.map