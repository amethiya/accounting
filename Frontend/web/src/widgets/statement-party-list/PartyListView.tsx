import type { Paginated, StatementPartyResponse } from '@books/shared';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { useStatementPartyColumns } from '../../entities/statement-party/index.js';
import type { UseListQueryParamsResult } from '../../shared/hooks/useListQueryParams.js';
import { useStatementTranslation } from '../../shared/i18n/index.js';
import { formatCount } from '../../shared/lib/format-count.js';
import { ApiErrorState, Button, DataTable, EmptyState, tablePages } from '../../shared/ui/index.js';
import type { FilterField } from '../../shared/ui/index.js';

export interface PartyListViewProps {
  /** The request behind the list. */
  list: Pick<UseQueryResult<Paginated<StatementPartyResponse>>, 'data' | 'isLoading' | 'error' | 'refetch'>;
  /** Search, sort, filters and page, from the address bar. */
  params: UseListQueryParamsResult;
  onRowClick: (row: StatementPartyResponse) => void;
  /** Buttons for the toolbar's right edge, such as Export. */
  toolbarActions?: ReactNode;
}

/** The parties list (T-0411 WP-D). */
export function PartyListView({ list, params, onRowClick, toolbarActions }: PartyListViewProps) {
  const { t } = useStatementTranslation();
  const columns = useStatementPartyColumns();
  const total = list.data?.total ?? 0;

  const filterFields: FilterField[] = [
    {
      type: 'select',
      name: 'hasUnassigned',
      label: t('statement:parties.filter.unassigned.label'),
      placeholder: t('statement:parties.filter.unassigned.any'),
      options: [{ value: 'true', label: t('statement:parties.filter.unassigned.some') }],
    },
    {
      type: 'select',
      name: 'hasAssigned',
      label: t('statement:parties.filter.assigned.label'),
      placeholder: t('statement:parties.filter.assigned.any'),
      options: [{ value: 'true', label: t('statement:parties.filter.assigned.some') }],
    },
    {
      type: 'select',
      name: 'linked',
      label: t('statement:parties.filter.linked.label'),
      placeholder: t('statement:parties.filter.linked.any'),
      options: [
        { value: 'true', label: t('statement:parties.filter.linked.yes') },
        { value: 'false', label: t('statement:parties.filter.linked.no') },
      ],
    },
  ];

  return (
    <DataTable
      tableId="statement.parties"
      density="compact"
      columns={columns}
      data={list.data?.data ?? []}
      loading={list.isLoading}
      error={
        list.error ? <ApiErrorState error={list.error} onRetry={() => void list.refetch()} what={t('statement:parties.what')} /> : undefined
      }
      search={{ value: params.searchInput, onChange: params.setSearchInput, placeholder: t('statement:parties.filter.search.placeholder') }}
      filters={{ fields: filterFields, values: params.filters, onApply: params.setFilters, onClear: params.clearFilters }}
      resultCount={t('statement:parties.resultCount', { count: total, n: formatCount(total) })}
      toolbarEnd={toolbarActions}
      sort={params.sort}
      onSortChange={params.setSort}
      pagination={tablePages(list.data, params)}
      onRowClick={onRowClick}
      getRowId={(row) => row.id}
      emptyState={
        params.isFiltered ? (
          <EmptyState
            title={t('statement:parties.empty.filtered')}
            action={
              <Button variant="secondary" onClick={params.clearFilters}>
                {t('common:actions.clearFilters')}
              </Button>
            }
          />
        ) : (
          <EmptyState title={t('statement:parties.empty.none')} />
        )
      }
    />
  );
}
