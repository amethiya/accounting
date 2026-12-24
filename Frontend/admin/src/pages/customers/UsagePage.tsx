import { adminUsageQuery } from '@books/shared';
import type { AdminUsageHintKind, AdminUsageQuery, AdminUsageView } from '@books/shared';
import { BookUser, ChartNoAxesColumn, CircleAlert, Clock, Lightbulb, Lock, PencilLine, TrendingDown, Users } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { ImproveNote } from './ImproveNote.js';
import { PlatformOnly } from './PlatformOnly.js';
import { UseBars } from './UseBars.js';
import { useAreaName, useUsage } from '../../entities/customer/index.js';
import { useUrlFilter } from '../../shared/hooks/useUrlFilter.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatCount } from '../../shared/lib/retention-format.js';
import { AreaChart, Badge, ChartCard, EmptyState, PageContainer, PageHeader, SectionCard, SegmentedControl, Skeleton, StatCard } from '../../shared/ui/index.js';
import type { StatCardTrend } from '../../shared/ui/index.js';
import { LoadFailed } from '../../widgets/customer-tables/index.js';

const DAYS = adminUsageQuery.shape.days.removeDefault().options;
const AUDIENCES = adminUsageQuery.shape.audience.removeDefault().options;
const HINT_ICON: Record<AdminUsageHintKind, LucideIcon> = { broken: CircleAlert, wanted: Lock, confusing: PencilLine, falling: TrendingDown, slow: Clock };
const HINT_INK: Record<AdminUsageHintKind, string> = { broken: 'text-danger', wanted: 'text-info', confusing: 'text-warning', falling: 'text-warning', slow: 'text-warning' };

function useTrendLabel(days: number) {
  const { t, i18n } = useAppTranslation('customers');
  return (now: number, before: number): StatCardTrend | undefined => {
    if (before === 0) return undefined;
    const direction = now > before ? 'up' : now < before ? 'down' : 'flat';
    const tone = ({ up: 'success', down: 'danger', flat: 'neutral' } as const)[direction];
    return { direction, tone, label: t('usage.before', { value: formatCount(before, i18n.language), days }) };
  };
}

function Hints({ hints }: { hints: AdminUsageView['hints'] }) {
  const { t } = useAppTranslation('customers');
  const nameOf = useAreaName();
  return (
    <SectionCard title={t('usage.improve')} description={t('usage.improveHint')}>
      {hints.length === 0 ? (
        <EmptyState variant="inline" icon={Lightbulb} title={t('usage.noHints')} />
      ) : (
        <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {hints.map((hint) => {
            const Icon = HINT_ICON[hint.kind];
            return (
              <li key={`${hint.kind}:${hint.area}`} className="flex items-start gap-3 rounded-lg border border-border p-4">
                <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${HINT_INK[hint.kind]}`} aria-hidden="true" />
                <span className="min-w-0 text-sm">
                  <span className="block font-semibold text-text">{nameOf(hint.area)}</span>
                  <span className="block text-text">{t(`usage.hint.${hint.kind}`, { count: hint.value })}</span>
                  <span className="block text-text-muted">{t(`usage.advice.${hint.kind}`)}</span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </SectionCard>
  );
}

function Report({ data }: { data: AdminUsageView }) {
  const { t, i18n } = useAppTranslation('customers');
  const nameOf = useAreaName();
  const trend = useTrendLabel(data.days);
  const n = (value: number) => formatCount(value, i18n.language);
  if (data.since === null) return <EmptyState icon={ChartNoAxesColumn} title={t('usage.empty')} description={t('usage.emptyHint')} />;
  const used = data.areas.filter((a) => a.people > 0);
  const unused = data.areas.filter((a) => a.people === 0);
  const people = trend(data.activePeople, data.previousActivePeople);
  const saves = trend(data.changes, data.previousChanges);
  return (
    <>
      <section aria-label={t('usage.glance')} className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <StatCard tone="info" icon={Users} label={t('usage.activePeople')} value={n(data.activePeople)} {...(people ? { trend: people } : {})} />
        {data.audience === 'business' ? null : <StatCard tone="primary" icon={BookUser} label={t('usage.activeFirms')} value={t('usage.ofTotal', { value: n(data.activeFirms), total: n(data.totalFirms) })} />}
        <StatCard tone="success" icon={PencilLine} label={t('usage.savesLabel')} value={n(data.changes)} {...(saves ? { trend: saves } : {})} />
      </section>
      <Hints hints={data.hints} />
      <ImproveNote />
      <ChartCard title={t('usage.trend')} description={t(data.trend.length < data.days ? 'usage.trendWeekly' : 'usage.trendDaily')} height={240}>
        <AreaChart
          data={data.trend.map((point) => ({ label: formatDate(point.from).slice(0, 5), people: point.people }))}
          categoryKey="label"
          series={[{ key: 'people', label: t('usage.activePeople'), color: 'chart1' }]}
          valueFormatter={n}
          categoryLabel={t('usage.day')}
          ariaLabel={t('usage.trend')}
        />
      </ChartCard>
      <SectionCard title={t('usage.areas')} description={t('usage.areasHint')}>
        {used.length === 0 ? <EmptyState variant="inline" title={t('usage.nobody')} /> : <UseBars rows={used} />}
      </SectionCard>
      {used.length > 0 && unused.length > 0 ? (
        <SectionCard title={t('usage.unused')} description={t('usage.unusedHint')}>
          <ul className="flex flex-wrap gap-2">
            {unused.map((a) => (
              <li key={a.area}>
                <Badge variant="neutral">{nameOf(a.area)}</Badge>
              </li>
            ))}
          </ul>
        </SectionCard>
      ) : null}
      <p className="text-sm text-text-muted">{t('usage.privacy', { date: formatDate(data.since) })}</p>
    </>
  );
}

/** `/usage` (M46): which parts of the app people use, and what to improve first. Counts only, never who. */
export function UsagePage() {
  const { t } = useAppTranslation('customers');
  const [days = '30', setDays] = useUrlFilter<AdminUsageQuery['days']>('days', DAYS);
  const [audience = 'accountant', setAudience] = useUrlFilter<AdminUsageQuery['audience']>('who', AUDIENCES);
  return (
    <PlatformOnly permission="audit.view" icon={ChartNoAxesColumn} title={t('usage.title')}>
      <PageContainer width="wide">
        <PageHeader icon={ChartNoAxesColumn} title={t('usage.title')} description={t('usage.description')} />
        <div className="flex flex-wrap items-center gap-2">
              <SegmentedControl aria-label={t('usage.whoFilter')} value={audience} onValueChange={(v) => setAudience(AUDIENCES.find((a) => a === v))} options={AUDIENCES.map((a) => ({ value: a, label: t(`usage.audience.${a}`) }))} />
              <SegmentedControl aria-label={t('usage.period')} value={days} onValueChange={(v) => setDays(DAYS.find((d) => d === v))} options={DAYS.map((d) => ({ value: d, label: t('usage.days', { days: d }) }))} />
            </div>
        <UsageBody days={days} audience={audience} />
      </PageContainer>
    </PlatformOnly>
  );
}

/** Below the access check, so a person without the right never sends the request. */
function UsageBody(query: AdminUsageQuery) {
  const usage = useUsage(query, true);
  if (usage.isError) return <LoadFailed query={usage} />;
  if (!usage.data) return <Skeleton className="h-96 w-full" />;
  return <Report data={usage.data} />;
}
