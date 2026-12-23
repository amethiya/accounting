import type { FileListQuery, FileStoreFolder, FileView } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { FolderOpen, Lock, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { FileRowActions } from './FileRowActions.js';
import { FolderGrid } from './FolderGrid.js';
import { FileTypeIcon, fileParentRoute, isFileFolder, isStoreFolder, isViewable, useCompanyFiles, useFileFolders } from '../../entities/company-file/index.js';
import { AddFilesDialog } from '../../features/add-files/index.js';
import { EditFileDialog } from '../../features/edit-file/index.js';
import { RemoveFileDialog } from '../../features/remove-file/index.js';
import { fetchFileContent } from '../../shared/api/files.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { translateApiError, useFilesTranslation } from '../../shared/i18n/index.js';
import { formatDate, formatDateTime } from '../../shared/lib/dates.js';
import { saveBlob } from '../../shared/lib/download.js';
import { splitFileSize } from '../../shared/lib/file-size.js';
import {
  ApiErrorState,
  Button,
  DataTable,
  EmptyState,
  FilterBar,
  PageContainer,
  PageHeader,
  Pagination,
  toast,
} from '../../shared/ui/index.js';

const SORT_KEYS = ['fileName', 'createdAt'] as const;
const FILTER_KEYS = ['folder'] as const;
const SEARCH_MIN = 2;

async function download(file: FileView): Promise<void> {
  try {
    const result = await fetchFileContent(file.source, file.id);
    saveBlob(result.blob, result.contentDisposition, file.fileName);
  } catch (e) {
    toast({ tone: 'danger', title: translateApiError(e) });
  }
}

async function view(file: FileView): Promise<void> {
  // Opened first, inside the click, so a popup blocker allows it; pointed at the file once the bytes arrive.
  const tab = window.open('', '_blank');
  try {
    const result = await fetchFileContent(file.source, file.id, { inline: true });
    const url = URL.createObjectURL(result.blob);
    if (tab) tab.location.href = url;
    else saveBlob(result.blob, result.contentDisposition, file.fileName);
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (e) {
    tab?.close();
    toast({ tone: 'danger', title: translateApiError(e) });
  }
}

/**
 * `/files` (T-2601): every paper of the business in one place. Folders people file into, and folders that fill
 * themselves from bills, expenses, bank statements, GST and requests. The server sends only what this person may see.
 */
export function FilesPage() {
  const { t } = useFilesTranslation();
  const params = useListQueryParams({ allowedSortKeys: SORT_KEYS, filterKeys: FILTER_KEYS });
  const folderParam = params.filters['folder'];
  const folder = isFileFolder(folderParam) ? folderParam : undefined;
  const search = params.search.length >= SEARCH_MIN ? params.search : '';

  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<FileView | null>(null);
  const [removing, setRemoving] = useState<FileView | null>(null);

  const folders = useFileFolders();
  const query = useCompanyFiles({
    page: params.page,
    pageSize: params.pageSize,
    ...(folder ? { folder } : {}),
    ...(search ? { search } : {}),
    ...(params.sort ? { sort: `${params.sort.key}:${params.sort.dir}` as FileListQuery['sort'] } : {}),
  });

  const visibleStoreFolders = useMemo<FileStoreFolder[]>(() => (folders.data?.folders ?? []).map((f) => f.folder).filter(isStoreFolder), [folders.data]);
  const canAdd = (folders.data?.folders ?? []).some((f) => f.canAdd);

  const columns = useMemo<ColumnDef<FileView, unknown>[]>(
    () => [
      {
        id: 'fileName',
        header: t('files:table.name'),
        meta: { sortKey: 'fileName', kind: 'text', label: t('files:table.name'), mobile: 'title' },
        cell: ({ row: { original: file } }) => (
          <div className="flex min-w-0 max-w-[26rem] items-start gap-2">
            <span className="mt-0.5">
              <FileTypeIcon contentType={file.contentType} />
            </span>
            <div className="min-w-0">
              <div className="truncate font-medium text-text" title={file.fileName}>
                {file.fileName}
              </div>
              {file.note ? (
                <div className="truncate text-xs text-text-muted" title={file.note}>
                  {file.note}
                </div>
              ) : null}
              {file.internal ? (
                <div className="flex items-center gap-1 text-xs font-medium text-warning">
                  <Lock aria-hidden="true" className="h-3 w-3" />
                  {t('files:table.internal')}
                </div>
              ) : null}
            </div>
          </div>
        ),
      },
      {
        id: 'folder',
        header: t('files:table.folder'),
        meta: { kind: 'text', label: t('files:table.folder'), mobile: 'subtitle' },
        cell: ({ row }) => <span className="whitespace-nowrap">{t(`files:folder.${row.original.folder}`)}</span>,
      },
      {
        id: 'parent',
        header: t('files:table.belongsTo'),
        meta: { kind: 'text', label: t('files:table.belongsTo'), mobile: 'detail' },
        cell: ({ row }) => {
          const parent = row.original.parent;
          const route = parent ? fileParentRoute(parent) : null;
          if (!parent || !route) return '—';
          const label = parent.label ?? t('files:table.openParent');
          return (
            <Link
              to={route}
              title={label}
              onClick={(e) => e.stopPropagation()}
              className="block max-w-[18rem] truncate rounded-sm text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {label}
            </Link>
          );
        },
      },
      {
        id: 'createdAt',
        header: t('files:table.added'),
        meta: { sortKey: 'createdAt', kind: 'date', label: t('files:table.added'), mobile: 'detail' },
        cell: ({ row }) => (
          <span className="whitespace-nowrap tabular-nums" title={formatDateTime(row.original.createdAt)}>
            {formatDate(row.original.createdAt)}
          </span>
        ),
      },
      { id: 'uploadedBy', header: t('files:table.addedBy'), meta: { kind: 'text', label: t('files:table.addedBy'), mobile: 'hidden' }, cell: ({ row }) => row.original.uploadedBy.name || '—' },
      {
        id: 'size',
        header: t('files:table.size'),
        meta: { kind: 'number', label: t('files:table.size'), mobile: 'hidden' },
        cell: ({ row }) => {
          const size = splitFileSize(row.original.sizeBytes);
          return <span className="whitespace-nowrap tabular-nums text-text-muted">{t(`files:size.${size.unit}`, { value: size.value })}</span>;
        },
      },
    ],
    [t],
  );

  function open(file: FileView) {
    if (!file.canOpen) toast({ tone: 'warning', title: t('files:cannotOpen') });
    else void (isViewable(file.contentType) ? view(file) : download(file));
  }

  const addButton = canAdd ? (
    <Button type="button" onClick={() => setAdding(true)}>
      <Plus aria-hidden="true" className="h-4 w-4" />
      {t('files:add.open')}
    </Button>
  ) : null;

  const rows = query.data?.data ?? [];
  const empty = search ? (
    <EmptyState variant="search" title={t('files:empty.filtered')} action={<Button type="button" variant="outline" onClick={params.clearFilters}>{t('files:clear')}</Button>} />
  ) : folder ? (
    <EmptyState icon={FolderOpen} title={t('files:empty.folder')} {...(isStoreFolder(folder) ? { action: addButton } : { description: t('files:empty.auto') })} />
  ) : (
    <EmptyState icon={FolderOpen} title={t('files:empty.all')} description={t('files:empty.allHint')} action={addButton} />
  );

  return (
    <PageContainer width="wide">
      <PageHeader title={t('files:title')} description={t('files:description')} icon={FolderOpen} primaryAction={addButton} />
      {folders.data ? <FolderGrid folders={folders.data.folders} selected={folder} onSelect={(next) => params.setFilter('folder', next)} /> : null}
      <FilterBar
        search={{ value: params.searchInput, onChange: params.setSearchInput, placeholder: t('files:searchPlaceholder') }}
        chips={folder ? [{ key: 'folder', label: t(`files:folder.${folder}`), onRemove: () => params.setFilter('folder', null) }] : []}
        onClearAll={params.clearFilters}
        resultCount={query.data ? t('files:count', { count: query.data.total }) : undefined}
      />
      {query.error ? (
        <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('files:what')} />
      ) : (
        <>
          <div className="rounded-lg border border-border bg-surface shadow-card">
            <DataTable
              tableId="files.list"
              columnChooser
              columns={columns}
              data={rows}
              loading={query.isPending}
              sort={params.sort ?? { key: 'createdAt', dir: 'desc' }}
              onSortChange={params.setSort}
              getRowId={(row) => `${row.source}:${row.id}`}
              onRowClick={open}
              emptyState={empty}
              rowActions={(file) => (
                <FileRowActions file={file} onView={() => void view(file)} onDownload={() => void download(file)} onEdit={() => setEditing(file)} onRemove={() => setRemoving(file)} />
              )}
            />
          </div>
          {query.data && query.data.total > 0 ? (
            <Pagination
              page={query.data.page}
              pageSize={query.data.pageSize}
              total={query.data.total}
              totalPages={query.data.totalPages}
              onPageChange={params.setPage}
              onPageSizeChange={params.setPageSize}
            />
          ) : null}
        </>
      )}
      <AddFilesDialog
        open={adding}
        onOpenChange={setAdding}
        folders={visibleStoreFolders}
        initialFolder={folder && isStoreFolder(folder) ? folder : undefined}
        onAdded={(target) => {
          // Show what was just added, unless the list already does.
          if (folder && folder !== target) params.setFilter('folder', target);
        }}
      />
      <EditFileDialog file={editing} folders={visibleStoreFolders} onOpenChange={(next) => !next && setEditing(null)} />
      <RemoveFileDialog file={removing} onOpenChange={(next) => !next && setRemoving(null)} />
    </PageContainer>
  );
}
