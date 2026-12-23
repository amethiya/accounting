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
        list={list}
        params={listParams}
        onRowClick={(row) => openEdit(row.id)}
        onUpload={openUpload}
      />
      <UploadDetailPanel uploadId={panel?.mode === 'edit' ? panel.id : null} onClose={closePanel} />
    </>
  );
}
