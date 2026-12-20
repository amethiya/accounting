import type { StatementUploadResponse } from '@books/shared';
import { UploadCloud } from 'lucide-react';

import { useMasterList } from '../../entities/master/index.js';
import { useUploadColumns } from '../../entities/statement-upload/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { enumLabel, useStatementTranslation } from '../../shared/i18n/index.js';
import { formatCount } from '../../shared/lib/format-count.js';
import {
  ApiErrorState,
  Button,
  Can,
  DataTable,
  EmptyState,
  FilterBar,
  Pagination,
  Select,
} from '../../shared/ui/index.js';


const ALL = 'all';

/** Bank-account filter. Only mounted with `masters.view`, so the account list is never requested without it. */
function BankAccountFilter({ value, onChange }: { value: string | undefined; onChange: (id: string | null) => void }) {
  const { t } = useStatementTranslation();
  const accounts = useMasterList('bank-accounts', { status: 'all', pageSize: 200 });
  return (
    <Select
      aria-label={t('statement:upload.list.filter.bankAccount')}
      className="w-full sm:w-56"
      options={[
        { value: ALL, label: t('statement:upload.list.filter.allBankAccounts') },
        ...(accounts.data?.data ?? []).map((account) => ({ value: account.id, label: account.name })),
      ]}
      value={value ?? ALL}
      onValueChange={(next) => onChange(next === ALL ? null : next)}
    />
  );
}

export interface UploadListViewProps {
  rows: StatementUploadResponse[];
  loading: boolean;
  error: unknown;
  onRetry: () => void;

  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;

  status: string;
  onStatusChange: (status: string) => void;
  bankAccountId: string | undefined;
  onBankAccountChange: (id: string | null) => void;
  hasActiveFilters: boolean;
  onClearFilters: () => void;

  onRowClick: (row: StatementUploadResponse) => void;
  onUpload: () => void;
}

/** The uploads list (T-0411 WP-B): bank-account and status filters, the table, pagination. */
export function UploadListView({
  rows,
  loading,
  error,
  onRetry,
  page,
  pageSize,
  total,
  totalPages,
  onPageChange,
  onPageSizeChange,
  status,
  onStatusChange,
  bankAccountId,
  onBankAccountChange,
  hasActiveFilters,
  onClearFilters,
  onRowClick,
  onUpload,
}: UploadListViewProps) {
  const canViewMasters = usePermission('masters.view');
  const { t } = useStatementTranslation();
  const columns = useUploadColumns();
  const statusOptions = [
    { value: 'active', label: t('statement:upload.list.filter.allStatuses') },
    ...(['queued', 'processing', 'needs_mapping', 'parsed', 'failed', 'discarded'] as const).map((value) => ({
      value,
      label: enumLabel(t, 'statementUploadStatus', value),
    })),
  ];

  if (error) {
    return <ApiErrorState error={error} onRetry={onRetry} what={t('statement:upload.what')} />;
  }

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

      <FilterBar
        chips={[
          ...(status !== 'active'
            ? [{ key: 'status', label: enumLabel(t, 'statementUploadStatus', status as 'queued'), onRemove: () => onStatusChange('active') }]
            : []),
          ...(bankAccountId
            ? [{ key: 'bankAccount', label: t('statement:upload.list.filter.bankAccountChip'), onRemove: () => onBankAccountChange(null) }]
            : []),
        ]}
        onClearAll={onClearFilters}
        resultCount={t('statement:upload.list.resultCount', { count: total, n: formatCount(total) })}
      >
        {canViewMasters ? <BankAccountFilter value={bankAccountId} onChange={onBankAccountChange} /> : null}
        <Select
          aria-label={t('statement:upload.list.filter.status')}
          className="w-full sm:w-56"
          options={statusOptions}
          value={status}
          onValueChange={onStatusChange}
        />
      </FilterBar>

      <DataTable
        tableId="statement.uploads"
        density="compact"
        columns={columns}
        data={rows}
        loading={loading}
        sort={null}
        onSortChange={() => undefined}
        onRowClick={onRowClick}
        getRowId={(row) => row.id}
        emptyState={
          hasActiveFilters ? (
            <EmptyState
              title={t('statement:upload.list.empty.filtered')}
              action={
                <Button variant="secondary" onClick={onClearFilters}>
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

      {rows.length > 0 || loading ? (
        <Pagination
          page={page}
          pageSize={pageSize}
          total={total}
          totalPages={totalPages}
          onPageChange={onPageChange}
          onPageSizeChange={onPageSizeChange}
        />
      ) : null}
    </div>
  );
}
