import type { LeadFollowUpView } from '@books/shared';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { finishFollowUp, listFollowUps } from '../../shared/api/crm.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useLeadsTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { ApiErrorState, Button, Can, Checkbox, PlainTable, StatusChip, col } from '../../shared/ui/index.js';

/** `/leads/follow-ups`: what was promised to leads and is not done yet, the oldest first. */
export function LeadFollowUpsPage() {
  const { t } = useLeadsTranslation();
  const [mine, setMine] = useState(false);
  const query = useModuleQuery(['leads', 'follow-ups', mine], (signal) => listFollowUps(mine, signal));
  const finish = useModuleMutation(finishFollowUp);
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('leads:tab.followUps')} />;
  return (
    <div className="flex flex-col gap-4">
      <label className="flex items-center gap-2 text-sm text-text">
        <Checkbox checked={mine} onChange={(e) => setMine(e.target.checked)} />
        {t('leads:list.mine')}
      </label>
      <PlainTable<LeadFollowUpView>
        tableId="leads.followUps"
        rows={query.data?.data ?? []}
        loading={query.isLoading}
        emptyTitle={t('leads:followUps.empty')}
        columns={[
          col('due', t('leads:detail.dueOn'), (r) => formatDate(r.dueOn ?? ''), { kind: 'date', mobile: 'subtitle' }),
          col(
            'lead',
            t('leads:field.name'),
            (r) => (
              <Link to={`/leads/list/${r.lead.id}`} className="font-medium text-primary hover:underline">
                {r.lead.name}
              </Link>
            ),
            { mobile: 'title' },
          ),
          col('phone', t('leads:field.phone'), (r) => r.lead.phone ?? '—'),
          col('note', t('leads:detail.note'), (r) => r.note),
          col('owner', t('leads:field.owner'), (r) => r.owner?.name ?? '—'),
          col('late', t('leads:field.status'), (r) => (r.overdue ? <StatusChip tone="danger">{t('leads:followUps.overdue')}</StatusChip> : null), { kind: 'status' }),
          col('done', t('common:record.actions'), (r) => (
            <Can permission="crm.edit">
              <Button size="sm" variant="secondary" onClick={() => void finish.mutateAsync(r.id)}>
                {t('leads:followUps.done')}
              </Button>
            </Can>
          )),
        ]}
      />
    </div>
  );
}
