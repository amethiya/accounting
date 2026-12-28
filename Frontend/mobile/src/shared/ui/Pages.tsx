import type { ReactNode } from 'react';

import { useT } from '../i18n';
import { Button, Empty, Failed, Loading } from './index';
import type { usePages } from '../lib/usePages';

type ListState = Pick<ReturnType<typeof usePages>['list'], 'isPending' | 'isError' | 'error' | 'refetch' | 'hasNextPage' | 'isFetchingNextPage' | 'fetchNextPage'>;

/** Loading, failed, empty, or the rows with "Show more" under them. */
export function Pages<R>({ pages: { list, rows }, empty, children }: { pages: { list: ListState; rows: R[] }; empty: string; children: (row: R) => ReactNode }) {
  const { t } = useT();
  if (list.isPending) return <Loading />;
  if (list.isError) return <Failed error={list.error} onRetry={() => void list.refetch()} />;
  if (rows.length === 0) return <Empty>{empty}</Empty>;
  return (
    <>
      {rows.map(children)}
      {list.hasNextPage ? <Button kind="secondary" label={t('actions.loadMore')} busy={list.isFetchingNextPage} onPress={() => void list.fetchNextPage()} /> : null}
    </>
  );
}
