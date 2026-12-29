import { platformAnalyticsWindow } from '@books/shared';
import type { CheckResult, PlatformAnalyticsWindow } from '@books/shared';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import {
  ActivityTrendCard,
  AttentionCard,
  CardError,
  GrowthTrendCard,
  HomeCharts,
  isForbidden,
  MoneyCards,
  OverviewStats,
  TenantMixCard,
  TopPartnersCard,
  WindowSelect,
} from './overview/index.js';
import { useAdminHome } from '../../entities/customer/index.js';
import { getAnalyticsOverview, getAnalyticsTrends, getHealth, listPartnerOptions } from '../../shared/api/index.js';
import { useSession } from '../../shared/hooks/useSession.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { Alert, CardGridSkeleton, CardSkeleton, EmptyState, PageContainer, PageHeader, SectionCard, Skeleton, StatusChip } from '../../shared/ui/index.js';
import { useVisibleNavSections } from '../../widgets/app-shell/index.js';

type HealthKey = 'db' | 'redis' | 'parser';
const HEALTH_CHECKS: HealthKey[] = ['db', 'redis', 'parser'];

const DEFAULT_WINDOW: PlatformAnalyticsWindow = '90d';

/**
 * Platform Overview, the admin landing page (T-4005 D6, T-2721, M46). For the platform's own people: what needs them and
 * what the platform earns (`GET /admin/home`). Then counts, growth, tenant mix, sign-ins and top partners from
 * `GET /platform/analytics/*`; a partner admin sees that part for their own partner. The health card shows `GET /health`.
 */
export function PlatformOverviewPage() {
  const { t } = useAppTranslation(['dashboard', 'common', 'shell']);
  const health = useQuery({
    queryKey: ['health'],
    queryFn: ({ signal }) => getHealth(signal),
    retry: false,
  });
  const { defaultScope } = useSession();
  const home = useAdminHome(defaultScope?.scopeType === 'platform');
  const [params, setParams] = useSearchParams();
  const parsedWindow = platformAnalyticsWindow.safeParse(params.get('window'));
  const window: PlatformAnalyticsWindow = parsedWindow.success ? parsedWindow.data : DEFAULT_WINDOW;
  const setWindow = useCallback(
    (next: PlatformAnalyticsWindow) => {
      setParams(
        (prev) => {
          const out = new URLSearchParams(prev);
          out.set('window', next);
          return out;
        },
        { replace: true },
      );
    },
    [setParams],
  );
  const overview = useQuery({ queryKey: ['platform-analytics', 'overview'], queryFn: ({ signal }) => getAnalyticsOverview(signal), retry: false });
  const trends = useQuery({ queryKey: ['platform-analytics', 'trends', window], queryFn: ({ signal }) => getAnalyticsTrends(window, signal), retry: false });
  // A role without company.view gets 403 on both calls: hide the analytics section, keep health and module cards (D4).
  const hideAnalytics = isForbidden(overview.error) && isForbidden(trends.error);
  const partnerScope = overview.data?.scope === 'partner';
  // The partner's own name (not the host brand) for the scope header; neutral text while loading or on failure (AC3).
  const partners = useQuery({
    queryKey: ['partners', 'options'],
    queryFn: ({ signal }) => listPartnerOptions(signal),
    enabled: partnerScope,
    retry: false,
  });
  const partnerName = partners.data?.find((p) => p.id === defaultScope?.scopeId)?.name;
  const sections = useVisibleNavSections().filter((section) => section.flat !== true);

  function checkLabel(check: CheckResult): string {
    return check.latencyMs === undefined
      ? t('dashboard:system.ok')
      : t('dashboard:system.okLatency', { ms: Math.round(check.latencyMs) });
  }

  /** Known raw error texts map to a translated label; unknown text falls back to the raw string. */
  function healthErrorLabel(error: string): string {
    if (/ECONNREFUSED|ENOTFOUND|fetch failed|connect/i.test(error)) return t('dashboard:system.errors.connectionRefused');
    if (/timed? ?out|ETIMEDOUT/i.test(error)) return t('dashboard:system.errors.timeout');
    // Fixed catalog text of PARSER_UNREACHABLE (Backend/api/src/common/error-catalog.ts).
    if (/statement reader could not be reached/i.test(error)) return t('dashboard:system.errors.unreachable');
    return error;
  }

  return (
    <PageContainer>
      <PageHeader
        title={t('dashboard:title')}
        description={partnerScope ? partnerName ? t('dashboard:subtitlePartner', { name: partnerName }) : t('dashboard:subtitlePartnerFallback') : t('dashboard:subtitle')}
      />

      {home.isError ? <CardError error={home.error} onRetry={() => void home.refetch()} /> : null}
      {home.isLoading ? (
        <>
          <CardSkeleton className="h-40" />
          <CardGridSkeleton />
        </>
      ) : null}
      {home.data ? <AttentionCard items={home.data.attention} /> : null}
      {home.data?.money ? <MoneyCards money={home.data.money} /> : null}
      {home.data ? <HomeCharts home={home.data} /> : null}

      {hideAnalytics ? null : (
        <>
          {overview.isError && !isForbidden(overview.error) ? (
            <CardError error={overview.error} onRetry={() => void overview.refetch()} />
          ) : (
            <OverviewStats data={overview.data} />
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-text">{t('dashboard:overview.trendsTitle')}</h2>
            <WindowSelect value={window} onChange={setWindow} />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <GrowthTrendCard data={trends.data} error={trends.error} onRetry={() => void trends.refetch()} showFirms={true} />
            <TenantMixCard data={overview.data} error={overview.error} onRetry={() => void overview.refetch()} />
          </div>

          {trends.data && trends.data.signIns !== null && trends.data.activeUsers !== null ? <ActivityTrendCard data={trends.data} /> : null}

          {overview.data?.topPartners ? <TopPartnersCard partners={overview.data.topPartners} /> : null}
        </>
      )}

      {/* The cards repeat the menu, so they are only for people who see no numbers above. */}
      {!hideAnalytics ? null : (
        <section aria-labelledby="overview-modules" className="flex flex-col gap-3">
          <div>
            <h2 id="overview-modules" className="text-lg font-semibold text-text">
              {t('dashboard:modules.title')}
            </h2>
            <p className="text-sm text-text-muted">{t('dashboard:modules.description')}</p>
          </div>
          {sections.length === 0 ? (
            <EmptyState variant="inline" title={t('dashboard:modules.empty')} />
          ) : (
            <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {sections.map((section) => {
                const Icon = section.icon;
                return (
                  <li key={section.id} className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-5 shadow-card">
                    <div className="flex items-start gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary-subtle text-primary">
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <h3 className="text-md font-semibold text-text">{t(`shell:nav.sections.${section.id}.label`)}</h3>
                        <p className="text-sm text-text-muted">{t(`shell:nav.sections.${section.id}.description`)}</p>
                      </div>
                    </div>
                    <ul className="flex flex-col gap-1 border-t border-border pt-3">
                      {section.items.map((leaf) => (
                        <li key={leaf.id}>
                          <Link
                            to={leaf.path}
                            className="group flex min-h-9 items-center justify-between gap-2 rounded-md px-2 text-sm font-medium text-text transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <span className="truncate">{t(`shell:nav.items.${leaf.id}`)}</span>
                            <ArrowRight className="h-4 w-4 shrink-0 text-text-subtle transition-colors group-hover:text-primary" aria-hidden="true" />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      <SectionCard title={t('dashboard:system.title')} description={t('dashboard:system.description')}>
        {health.isLoading ? (
          <div role="status" aria-busy="true" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <span className="sr-only">{t('dashboard:system.checking')}</span>
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-16 w-full" />
            ))}
          </div>
        ) : null}
        {health.isError ? (
          <Alert
            tone="danger"
            title={t('dashboard:system.unreachableTitle')}
            description={health.error ? translateApiError(health.error) : t('dashboard:system.unknownError')}
          />
        ) : null}
        {health.isSuccess ? (
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <li className="flex flex-col gap-1.5 rounded-lg border border-border bg-surface-muted px-4 py-3">
              <span className="text-sm font-medium text-text">{t('dashboard:system.api')}</span>
              <span>
                <StatusChip tone="success" dot>
                  {t('dashboard:system.ok')}
                </StatusChip>
              </span>
            </li>
            {HEALTH_CHECKS.map((key) => {
              const check = health.data.checks[key];
              return (
                <li key={key} className="flex flex-col gap-1.5 rounded-lg border border-border bg-surface-muted px-4 py-3">
                  <span className="text-sm font-medium text-text">{t(`dashboard:system.${key}`)}</span>
                  <span>
                    <StatusChip tone={check.ok ? 'success' : 'danger'} dot>
                      {check.ok ? checkLabel(check) : t('dashboard:system.checkUnreachable')}
                    </StatusChip>
                  </span>
                  {!check.ok && check.error ? <span className="text-xs text-text-muted">{healthErrorLabel(check.error)}</span> : null}
                </li>
              );
            })}
          </ul>
        ) : null}
      </SectionCard>
    </PageContainer>
  );
}
