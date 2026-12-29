import { LEAD_SOURCES } from '@books/shared';
import type { LeadReport } from '@books/shared';
import { Banknote, Percent, Trophy, UserPlus } from 'lucide-react';
import { useState } from 'react';

import { getLeadReport } from '../../shared/api/crm.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useLeadsTranslation } from '../../shared/i18n/index.js';
import { isIsoDate } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { ApiErrorState, FormField, Input, PageSkeleton, PlainTable, SectionCard, StatCard, col } from '../../shared/ui/index.js';

type Group = LeadReport['total'];

/** `/leads/report`: leads entered in a period, how many were won, and why the others were lost. */
export function LeadReportPage() {
  const { t } = useLeadsTranslation();
  const [range, setRange] = useState<{ from?: string; to?: string }>({});
  const valid = Object.values(range).every(isIsoDate);
  const query = useModuleQuery(['leads', 'report', range], (signal) => getLeadReport(range, signal), valid);
  const r = query.data;
  const rate = (g: Group) => (g.winRate === null ? '—' : `${g.winRate}%`);
  const sourceName = (key: string) => {
    const source = LEAD_SOURCES.find((s) => s === key);
    return source ? t(`leads:source.${source}`) : key;
  };
  const groups = (title: string, rows: Group[], label: (key: string) => string) => (
    <SectionCard title={title}>
      <PlainTable<Group>
        tableId="leads.report.groups"
        rows={rows}
        getRowId={(g) => g.key}
        emptyTitle={t('leads:report.empty')}
        columns={[
          col('key', title, (g) => label(g.key), { mobile: 'title' }),
          col('leads', t('leads:report.leads'), (g) => String(g.leads), { kind: 'number' }),
          col('won', t('leads:report.won'), (g) => String(g.won), { kind: 'number' }),
          col('lost', t('leads:report.lost'), (g) => String(g.lost), { kind: 'number' }),
          col('value', t('leads:report.wonValue'), (g) => formatMoney(g.wonValue), { kind: 'money' }),
          col('rate', t('leads:report.winRate'), rate, { kind: 'number' }),
        ]}
      />
    </SectionCard>
  );
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-3">
        <FormField label={t('leads:report.from')}>
          <Input type="date" value={range.from ?? r?.from ?? ''} onChange={(e) => setRange((p) => ({ ...p, from: e.target.value }))} />
        </FormField>
        <FormField label={t('leads:report.to')}>
          <Input type="date" value={range.to ?? r?.to ?? ''} onChange={(e) => setRange((p) => ({ ...p, to: e.target.value }))} />
        </FormField>
      </div>
      {query.isError ? <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('leads:tab.report')} /> : null}
      {query.isPending ? <PageSkeleton variant="figures" /> : null}
      {r && !query.isError ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard tone="info" icon={UserPlus} label={t('leads:report.leads')} value={String(r.total.leads)} />
            <StatCard tone="success" icon={Trophy} label={t('leads:report.won')} value={String(r.total.won)} />
            <StatCard tone="primary" icon={Banknote} label={t('leads:report.wonValue')} value={formatMoney(r.total.wonValue)} />
            <StatCard tone="warning" icon={Percent} label={t('leads:report.winRate')} value={rate(r.total)} />
          </div>
          <SectionCard title={t('leads:report.funnel')}>
            <PlainTable<LeadReport['funnel'][number]>
              tableId="leads.report.funnel"
              rows={r.funnel}
              getRowId={(f) => f.stageId}
              emptyTitle={t('leads:report.empty')}
              columns={[col('stage', t('leads:field.stage'), (f) => f.name, { mobile: 'title' }), col('reached', t('leads:report.reached'), (f) => String(f.reached), { kind: 'number' })]}
            />
          </SectionCard>
          {groups(t('leads:report.bySource'), r.bySource, (key) => sourceName(key))}
          {groups(t('leads:report.byOwner'), r.byOwner, (key) => key || t('leads:report.nobody'))}
          <SectionCard title={t('leads:report.lostReasons')}>
            <PlainTable<LeadReport['lostReasons'][number]>
              tableId="leads.report.lost"
              rows={r.lostReasons}
              getRowId={(x) => x.reason}
              emptyTitle={t('leads:report.empty')}
              columns={[col('reason', t('leads:report.reason'), (x) => x.reason || '—', { mobile: 'title' }), col('leads', t('leads:stages.leads'), (x) => String(x.leads), { kind: 'number' })]}
            />
          </SectionCard>
        </>
      ) : null}
    </div>
  );
}
