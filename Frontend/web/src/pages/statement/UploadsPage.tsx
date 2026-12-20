import { useOutletContext } from 'react-router-dom';

import type { StatementOutletContext } from './StatementLayout.js';
import { useStatementUploads } from '../../entities/statement-upload/index.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { usePanelParam } from '../../shared/hooks/usePanelParam.js';
import { UploadDetailPanel, UploadListView } from '../../widgets/statement-upload-list/index.js';

const FILTER_KEYS = ['status', 'bankAccountId'] as const;

/** `/statement/uploads`: the uploads list with URL-state filters, and the `?panel=<id>` detail sheet. */
export function UploadsPage() {
  const listParams = useListQueryParams({ allowedSortKeys: [], filterKeys: FILTER_KEYS, defaultPageSize: 25 });
  const { panel, openEdit, closePanel } = usePanelParam();
  const { openUpload } = useOutletContext<StatementOutletContext>();

  const status = listParams.filters.status ?? 'active';
  const bankAccountId = listParams.filters.bankAccountId;
  const list = useStatementUploads({
    page: listParams.page,
    pageSize: listParams.pageSize,
    status: status as 'active',
    ...(bankAccountId ? { bankAccountId } : {}),
  });

  return (
    <>
      <UploadListView
        rows={list.data?.data ?? []}
        loading={list.isLoading}
        error={list.error}
        onRetry={() => void list.refetch()}
        page={list.data?.page ?? listParams.page}
        pageSize={list.data?.pageSize ?? listParams.pageSize}
        total={list.data?.total ?? 0}
        totalPages={list.data?.totalPages ?? 1}
        onPageChange={listParams.setPage}
        onPageSizeChange={listParams.setPageSize}
        status={status}
        onStatusChange={(next) => listParams.setFilter('status', next === 'active' ? null : next)}
        bankAccountId={bankAccountId}
        onBankAccountChange={(id) => listParams.setFilter('bankAccountId', id)}
        hasActiveFilters={status !== 'active' || Boolean(bankAccountId)}
        onClearFilters={listParams.clearFilters}
        onRowClick={(row) => openEdit(row.id)}
        onUpload={openUpload}
      />
      <UploadDetailPanel uploadId={panel?.mode === 'edit' ? panel.id : null} onClose={closePanel} />
    </>
  );
}
