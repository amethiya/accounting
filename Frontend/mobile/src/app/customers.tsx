import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';

import { listCompanies } from '../shared/api/endpoints';
import { useT } from '../shared/i18n';
import { useDebounced } from '../shared/lib/useDebounced';
import { useSession } from '../shared/session/store';
import { useBack } from '../shared/session/useBack';
import { Button, Empty, Failed, Field, ListRow, Loading, Screen } from '../shared/ui';

/** An accountant picks whose reports to read. */
export default function Customers() {
  const { t } = useT();
  const router = useRouter();
  const back = useBack();
  const userId = useSession((s) => s.user?.id);
  const [search, setSearch] = useState('');
  const term = useDebounced(search.trim());
  const list = useInfiniteQuery({
    queryKey: [userId, 'companies', term],
    queryFn: ({ pageParam, signal }) => listCompanies(term, pageParam, signal),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
    placeholderData: keepPreviousData,
  });
  const rows = list.data?.pages.flatMap((p) => p.data) ?? [];
  return (
    <Screen title={t('reports.pick')} onBack={back}>
      <Field label={t('workspace.search')} value={search} onChangeText={setSearch} autoCorrect={false} />
      {list.isPending ? (
        <Loading />
      ) : list.isError ? (
        <Failed error={list.error} onRetry={() => void list.refetch()} />
      ) : rows.length === 0 ? (
        <Empty>{t('state.empty')}</Empty>
      ) : (
        rows.map((c) => <ListRow key={c.id} title={c.name} {...(c.gstin ? { caption: c.gstin } : {})} onPress={() => router.push({ pathname: '/customer/[id]', params: { id: c.id, name: c.name } })} />)
      )}
      {list.hasNextPage ? <Button kind="secondary" label={t('actions.loadMore')} busy={list.isFetchingNextPage} onPress={() => void list.fetchNextPage()} /> : null}
    </Screen>
  );
}
