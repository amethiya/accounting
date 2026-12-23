import { FX_KINDS } from '@books/shared';
import type { FxDocumentView } from '@books/shared';
import { Plus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

import { fxMoney } from './fx-helpers.js';
import { StateChip } from './fx.js';
import { listFxDocuments } from '../../shared/api/multicurrency.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useFxTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { Button, Can, FilterBar, RecordTable, SegmentedControl, col } from '../../shared/ui/index.js';

const KINDS = ['all', ...FX_KINDS] as const;

/** `/multicurrency/documents`. */
export function FxDocumentsPage() {
  const { t } = useFxTranslation();
  const navigate = useNavigate();
  const list = useListQueryParams({ allowedSortKeys: [], filterKeys: ['kind'] });
  const kind = list.filters.kind ?? 'all';
  const params = { page: list.page, pageSize: list.pageSize, search: list.search || undefined, kind };
  const query = useModuleQuery(['multicurrency', 'documents', params], (signal) => listFxDocuments(params, signal));
  const open = (path: string) => () => navigate(`/multicurrency/documents/${path}`);
  const make = { invoice: open('new/invoice'), bill: open('new/bill') };
  return (
    <div className="flex flex-col gap-4">
      <FilterBar
        search={{ value: list.searchInput, onChange: list.setSearchInput, placeholder: t('multicurrency:list.search') }}
        actions={
          <Can permission="multicurrency.create">
            <Button type="button" variant="secondary" onClick={make.bill}>
              {t('multicurrency:list.newBill')}
            </Button>
            <Button type="button" onClick={make.invoice}>
              <Plus aria-hidden="true" className="h-4 w-4" />
              {t('multicurrency:list.newInvoice')}
            </Button>
          </Can>
        }
      >
        <SegmentedControl aria-label={t('multicurrency:field.status')} options={KINDS.map((v) => ({ value: v, label: t(`multicurrency:kind.${v}`) }))} value={kind} onValueChange={(v) => list.setFilter('kind', v === 'all' ? null : v)} />
      </FilterBar>
      <RecordTable<FxDocumentView>
        tableId="multicurrency.documents"
        query={query}
        list={list}
        what={t('multicurrency:tab.documents')}
        emptyTitle={t('multicurrency:list.emptyTitle')}
        emptyBody={t('multicurrency:list.emptyBody')}
        onRowClick={(row) => navigate(`/multicurrency/documents/${row.id}`)}
        columns={[
          col('number', t('multicurrency:field.number'), (r) => <span className="font-medium">{r.number}</span>, { mobile: 'title' }),
          col('party', t('multicurrency:field.party'), (r) => r.party.name, { mobile: 'subtitle' }),
          col('date', t('multicurrency:field.date'), (r) => formatDate(r.date), { kind: 'date' }),
          col('total', t('multicurrency:field.total'), (r) => fxMoney(r.currency, r.foreignTotal), { kind: 'money' }),
          col('inr', t('multicurrency:field.inRupees'), (r) => formatMoney(r.inrTotal), { kind: 'money' }),
          col('open', t('multicurrency:field.open'), (r) => fxMoney(r.currency, r.foreignOpen), { kind: 'money' }),
          col('state', t('multicurrency:field.status'), (r) => <StateChip state={r.state} />, { kind: 'status' }),
        ]}
      />
    </div>
  );
}
