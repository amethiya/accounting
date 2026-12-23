import type { LeadView } from '@books/shared';
import { useNavigate } from 'react-router-dom';

import { AddLead } from './AddLead.js';
import { listLeads } from '../../shared/api/crm.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useLeadsTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { Checkbox, FilterBar, RecordTable, SegmentedControl, StatusChip, col } from '../../shared/ui/index.js';

const TONE = { open: 'info', won: 'success', lost: 'neutral' } as const;

/** `/leads/list`: every lead, the ones needing a follow-up first. */
export function LeadsPage() {
  const { t } = useLeadsTranslation();
  const navigate = useNavigate();
  const list = useListQueryParams({ allowedSortKeys: [], filterKeys: ['show', 'mine'] });
  const status = list.filters.show ?? 'open';
  const mine = list.filters.mine === 'yes';
  const params = { page: list.page, pageSize: list.pageSize, search: list.search || undefined, status, ...(mine ? { mine } : {}) };
  const query = useModuleQuery(['leads', 'list', params], (signal) => listLeads(params, signal));
  return (
    <div className="flex flex-col gap-4">
      <FilterBar search={{ value: list.searchInput, onChange: list.setSearchInput, placeholder: t('leads:list.search') }} actions={<AddLead />}>
        <SegmentedControl
          aria-label={t('leads:field.status')}
          options={(['open', 'won', 'lost', 'all'] as const).map((v) => ({ value: v, label: t(`leads:status.${v}`) }))}
          value={status}
          onValueChange={(v) => list.setFilter('show', v === 'open' ? null : v)}
        />
        <label className="flex items-center gap-2 text-sm text-text">
          <Checkbox checked={mine} onChange={(e) => list.setFilter('mine', e.target.checked ? 'yes' : null)} />
          {t('leads:list.mine')}
        </label>
      </FilterBar>
      <RecordTable<LeadView>
        tableId="leads.list"
        query={query}
        list={list}
        what={t('leads:what')}
        emptyTitle={t('leads:list.emptyTitle')}
        emptyBody={t('leads:list.emptyBody')}
        onRowClick={(r) => navigate(`/leads/list/${r.id}`)}
        columns={[
          col('name', t('leads:field.name'), (r) => <span className="font-medium">{r.name}</span>, { mobile: 'title' }),
          col('phone', t('leads:field.phone'), (r) => r.phone ?? '—', { mobile: 'subtitle' }),
          col('source', t('leads:field.source'), (r) => t(`leads:source.${r.source}`)),
          col('owner', t('leads:field.owner'), (r) => r.owner?.name ?? '—'),
          col('next', t('leads:field.next'), (r) => (r.nextFollowUp ? formatDate(r.nextFollowUp) : '—'), { kind: 'date' }),
          col('value', t('leads:field.expectedValue'), (r) => formatMoney(r.expectedValue), { kind: 'money' }),
          col('stage', t('leads:field.stage'), (r) => <StatusChip tone={TONE[r.stage.kind]}>{r.stage.name}</StatusChip>, { kind: 'status' }),
        ]}
      />
    </div>
  );
}
