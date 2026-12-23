import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { Alert, Button, Pagination } from '../../shared/ui/index.js';

interface PageOf {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export function LoadFailed({ query }: { query: Pick<UseQueryResult, 'error' | 'refetch'> }) {
  const { t } = useAppTranslation('customers');
  return (
    <>
      <Alert tone="danger" title={t('loadFailed')} description={translateApiError(query.error)} />
      <div>
        <Button variant="secondary" onClick={() => void query.refetch()}>
          {t('retry')}
        </Button>
      </div>
    </>
  );
}

/** A list with its error, and its page numbers when it does not fit on one page. */
export function PagedList({ query, onPage, onPageSize, children }: { query: UseQueryResult<PageOf>; onPage: (page: number) => void; onPageSize: (size: number) => void; children: ReactNode }) {
  if (query.isError) return <LoadFailed query={query} />;
  const data = query.data;
  return (
    <>
      {children}
      {data && data.total > data.pageSize ? (
        <Pagination page={data.page} pageSize={data.pageSize} total={data.total} totalPages={data.totalPages} onPageChange={onPage} onPageSizeChange={onPageSize} />
      ) : null}
    </>
  );
}
