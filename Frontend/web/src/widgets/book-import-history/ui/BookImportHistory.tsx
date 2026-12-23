import { History } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { BookImportStatusChip, useBookImports } from '../../../entities/book-import/index.js';
import { useBookImportTranslation } from '../../../shared/i18n/index.js';
import { formatDateTime } from '../../../shared/lib/dates.js';
import { ApiErrorState, EmptyState, Pagination, SectionCard, Skeleton } from '../../../shared/ui/index.js';

/** Every import of the company, newest first. */
export function BookImportHistory() {
  const { t } = useBookImportTranslation();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const query = useBookImports(page, pageSize);
  const items = query.data?.data ?? [];

  return (
    <SectionCard title={t('bookImport:history.title')} description={t('bookImport:history.description')} bodyClassName="flex flex-col gap-3">
      {query.isPending ? (
        <Skeleton className="h-24 w-full" />
      ) : query.isError ? (
        <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('bookImport:history.what')} />
      ) : items.length === 0 ? (
        <EmptyState icon={History} variant="inline" title={t('bookImport:history.empty')} description={t('bookImport:history.emptyHint')} />
      ) : (
        <>
          <ul className="divide-y divide-border">
            {items.map((item) => {
              const names = item.files.map((f) => f.name).join(', ');
              return (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div className="min-w-0">
                    <Link to={`/import-books/${item.id}`} className="break-all text-sm font-medium text-primary underline underline-offset-2">
                      {names}
                    </Link>
                    <p className="text-xs text-text-muted">{t('bookImport:history.by', { name: item.createdBy.name, date: formatDateTime(item.createdAt) })}</p>
                  </div>
                  <BookImportStatusChip status={item.status} />
                </li>
              );
            })}
          </ul>
          {(query.data?.totalPages ?? 1) > 1 ? (
            <Pagination
              page={page}
              pageSize={pageSize}
              total={query.data?.total ?? 0}
              totalPages={query.data?.totalPages ?? 1}
              onPageChange={setPage}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setPage(1);
              }}
            />
          ) : null}
        </>
      )}
    </SectionCard>
  );
}
