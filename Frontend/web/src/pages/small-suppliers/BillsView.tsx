import { smallBillAcceptedBody } from '@books/shared';
import type { SmallBillListQuery, SmallBillView } from '@books/shared';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { reviewDocumentRoute } from '../../entities/review-item/index.js';
import { listSmallBills, saveSmallBillAccepted } from '../../shared/api/small-suppliers.js';
import type { UseListQueryParamsResult } from '../../shared/hooks/useListQueryParams.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useSmallSuppliersTranslation } from '../../shared/i18n/index.js';
import type { SmallSuppliersT } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { Button, Can, Drawer, FilterBar, RecordForm, RecordTable, SegmentedControl, StatusChip, col, toast } from '../../shared/ui/index.js';

const TONE = { late: 'danger', soon: 'warning', later: 'neutral' } as const;

function timeLeft(t: SmallSuppliersT, days: number): string {
  if (days === 0) return t('smallSuppliers:left.today');
  return days < 0 ? t('smallSuppliers:left.late', { count: -days }) : t('smallSuppliers:left.left', { count: days });
}

/** Unpaid bills of the suppliers the rule covers, the most urgent first. */
export function BillsView({ list, onRecord }: { list: UseListQueryParamsResult; onRecord: () => void }) {
  const { t } = useSmallSuppliersTranslation();
  const navigate = useNavigate();
  const show = (list.filters.show ?? 'all') as SmallBillListQuery['show'];
  const [changing, setChanging] = useState<SmallBillView | null>(null);
  const params = {
    page: list.page,
    pageSize: list.pageSize,
    search: list.search || undefined,
    show,
  };
  const query = useModuleQuery(['small-suppliers', 'bills', params], (signal) => listSmallBills(params, signal));
  const save = useModuleMutation(({ bill, body }: { bill: SmallBillView; body: Parameters<typeof saveSmallBillAccepted>[1] }) => saveSmallBillAccepted(bill, body));

  return (
    <>
      <FilterBar
        search={{
          value: list.searchInput,
          onChange: list.setSearchInput,
          placeholder: t('smallSuppliers:bills.search'),
        }}
      >
        <SegmentedControl
          aria-label={t('smallSuppliers:show.label')}
          options={(['all', 'late', 'soon'] as const).map((v) => ({
            value: v,
            label: t(`smallSuppliers:show.${v}`),
          }))}
          value={show}
          onValueChange={(v) => list.setFilter('show', v === 'all' ? null : v)}
        />
      </FilterBar>
      <RecordTable<SmallBillView>
        tableId="small-suppliers.bills"
        query={query}
        list={list}
        what={t('smallSuppliers:bills.what')}
        emptyTitle={t('smallSuppliers:bills.emptyTitle')}
        emptyBody={t('smallSuppliers:bills.emptyBody')}
        emptyAction={
          <Can permission="purchase.edit">
            <Button variant="secondary" onClick={onRecord}>
              {t('smallSuppliers:bills.emptyAction')}
            </Button>
          </Can>
        }
        onRowClick={(r) => navigate(reviewDocumentRoute(r.type, r.id) ?? '/purchase/bills')}
        columns={[
          col('supplier', t('smallSuppliers:field.supplier'), (r) => <span className="font-medium">{r.supplier.name}</span>, { mobile: 'title' }),
          col('number', t('smallSuppliers:field.number'), (r) => r.number ?? '—', { mobile: 'subtitle' }),
          col('size', t('smallSuppliers:field.size'), (r) => t(`smallSuppliers:size.${r.size}`)),
          col('from', t('smallSuppliers:field.countedFrom'), (r) => formatDate(r.countedFrom), { kind: 'date' }),
          col('days', t('smallSuppliers:field.daysAllowed'), (r) => t('smallSuppliers:days', { count: r.daysAllowed }), { kind: 'number' }),
          col('payBy', t('smallSuppliers:field.payBy'), (r) => <span className="font-medium">{formatDate(r.payBy)}</span>, { kind: 'date' }),
          col('left', t('smallSuppliers:field.left'), (r) => <StatusChip tone={TONE[r.state]}>{timeLeft(t, r.daysLeft)}</StatusChip>, { kind: 'status' }),
          col('balance', t('smallSuppliers:field.balance'), (r) => formatMoney(r.balance), { kind: 'money' }),
          col('action', t('smallSuppliers:field.action'), (r) => (
            <Can permission="purchase.edit">
              <Button
                size="sm"
                variant="secondary"
                onClick={(e) => {
                  e.stopPropagation();
                  setChanging(r);
                }}
              >
                {t('smallSuppliers:bills.change')}
              </Button>
            </Can>
          )),
        ]}
      />
      <Drawer
        open={changing !== null}
        onOpenChange={(o) => (o ? undefined : setChanging(null))}
        title={t('smallSuppliers:bills.changeTitle')}
        description={
          changing
            ? t('smallSuppliers:bills.changeBody', {
                number: changing.number ?? '—',
                supplier: changing.supplier.name,
              })
            : undefined
        }
      >
        {changing ? (
          <RecordForm
            columns={1}
            schema={smallBillAcceptedBody}
            initial={{ acceptedOn: changing.acceptedOn ?? '' }}
            onCancel={() => setChanging(null)}
            onSubmit={async (body) => {
              await save.mutateAsync({ bill: changing, body });
              toast({ tone: 'success', title: t('common:record.saved') });
              setChanging(null);
            }}
            fields={[
              {
                name: 'acceptedOn',
                label: t('smallSuppliers:field.acceptedOn'),
                kind: 'date',
                hint: t('smallSuppliers:hint.acceptedOn'),
              },
            ]}
          />
        ) : null}
      </Drawer>
    </>
  );
}
