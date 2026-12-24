import type { Paginated, StatementUploadResponse } from '@books/shared';
import type { UseQueryResult } from '@tanstack/react-query';
import { UploadCloud } from 'lucide-react';

import { useMasterList } from '../../entities/master/index.js';
import { useUploadColumns } from '../../entities/statement-upload/index.js';
import type { UseListQueryParamsResult } from '../../shared/hooks/useListQueryParams.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { enumLabel, useStatementTranslation } from '../../shared/i18n/index.js';
import { formatCount } from '../../shared/lib/format-count.js';
import { ApiErrorState, Button, Can, DataTable, EmptyState, tablePages } from '../../shared/ui/index.js';
import type { FilterField } from '../../shared/ui/index.js';

const STATUSES = ['queued', 'processing', 'needs_mapping', 'parsed', 'failed', 'discarded'] as const;

export interface UploadListViewProps {
  /** The request behind the list. */
  list: Pick<UseQueryResult<Paginated<StatementUploadResponse>>, 'data' | 'isLoading' | 'error' | 'refetch'>;
  /** Filters and page, from the address bar. */
  params: UseListQueryParamsResult;
  onRowClick: (row: StatementUploadResponse) => void;
  onUpload: () => void;
}

/** The uploads list (T-0411 WP-B). */
export function UploadListView({ list, params, onRowClick, onUpload }: UploadListViewProps) {
  const { t } = useStatementTranslation();
  const columns = useUploadColumns();
  const canViewMasters = usePermission('masters.view');
  // Never asked for without the permission: the server would refuse.
  const accounts = useMasterList('bank-accounts', { status: 'all', pageSize: 200 }, { enabled: canViewMasters });
  const total = list.data?.total ?? 0;

  const filterFields: FilterField[] = [
    {
      type: 'select',
      name: 'bankAccountId',
      hidden: !canViewMasters && !params.filters.bankAccountId,
      label: t('statement:upload.list.filter.bankAccount'),
      placeholder: t('statement:upload.list.filter.allBankAccounts'),
      options: (accounts.data?.data ?? []).map((account) => ({ value: account.id, label: account.name })),
    },
    {
      type: 'select',
      name: 'status',
      label: t('statement:upload.list.filter.status'),
      placeholder: t('statement:upload.list.filter.allStatuses'),
      options: STATUSES.map((value) => ({ value, label: enumLabel(t, 'statementUploadStatus', value) })),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <Can permission="statement.create">
        <button
          type="button"
          onClick={onUpload}
          className="flex w-full flex-col items-center gap-1 rounded-lg border-2 border-dashed border-border-strong bg-surface-muted px-4 py-6 text-center transition-colors hover:bg-primary-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span aria-hidden="true" className="flex h-10 w-10 items-center justify-center rounded-full bg-surface text-primary shadow-card">
            <UploadCloud className="h-5 w-5" />
          </span>
          <span className="text-base font-medium text-text">{t('statement:upload.dropzone.card.title')}</span>
          <span className="text-sm text-text-muted">{t('statement:upload.dropzone.card.hint')}</span>
        </button>
      </Can>
      <DataTable
        tableId="statement.uploads"
        density="compact"
        columns={columns}
        data={list.data?.data ?? []}
        loading={list.isLoading}
        error={
          list.error ? <ApiErrorState error={list.error} onRetry={() => void list.refetch()} what={t('statement:upload.what')} /> : undefined
        }
        filters={{ fields: filterFields, values: params.filters, onApply: params.setFilters, onClear: params.clearFilters }}
        resultCount={t('statement:upload.list.resultCount', { count: total, n: formatCount(total) })}
        pagination={tablePages(list.data, params)}
        onRowClick={onRowClick}
        getRowId={(row) => row.id}
        emptyState={
          params.isFiltered ? (
            <EmptyState
              title={t('statement:upload.list.empty.filtered')}
              action={
                <Button variant="secondary" onClick={params.clearFilters}>
                  {t('common:actions.clearFilters')}
                </Button>
              }
            />
          ) : (
            <EmptyState
              title={t('statement:upload.list.empty.noneTitle')}
              description={t('statement:upload.list.empty.noneBody')}
              action={
                <Can permission="statement.create">
                  <Button onClick={onUpload}>{t('statement:nav.upload')}</Button>
                </Can>
              }
            />
          )
        }
      />
    </div>
  );
}
