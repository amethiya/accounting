import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';

import { listCompanies, listScopes, openCompany } from '../shared/api/endpoints';
import { errorText, useT } from '../shared/i18n';
import { useDebounced } from '../shared/lib/useDebounced';
import { signOut } from '../shared/session/start';
import { useSession } from '../shared/session/store';
import { PLATFORM } from '../shared/session/types';
import type { Workspace } from '../shared/session/types';
import { Button, Empty, Failed, Field, ListRow, Loading, Notice, Screen, Txt } from '../shared/ui';

/** Choose the company, or the accounting firm, to work in. */
export default function WorkspaceScreen() {
  const { t } = useT();
  const router = useRouter();
  const userId = useSession((s) => s.user?.id);
  const current = useSession((s) => s.workspace);
  const [search, setSearch] = useState('');
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const term = useDebounced(search.trim());

  const scopes = useQuery({ queryKey: [userId, 'scopes'], queryFn: ({ signal }) => listScopes(signal) });
  const companies = useInfiniteQuery({
    queryKey: [userId, 'companies', term],
    queryFn: ({ pageParam, signal }) => listCompanies(term, pageParam, signal),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
    placeholderData: keepPreviousData,
  });
  const isPlatform = scopes.data?.data.some((s) => s.scopeType === 'platform') === true;
  const firms = (scopes.data?.data ?? []).filter((s) => s.scopeType === 'ca_firm' && s.scopeId !== null);
  const rows = companies.data?.pages.flatMap((p) => p.data) ?? [];

  async function choose(find: () => Promise<Workspace>) {
    if (opening) return;
    setOpening(true);
    setError(null);
    try {
      const next = await find();
      await useSession.getState().setWorkspace(next);
      // Back to the one home there is. A second one on top would bring the phone's back button to the first.
      router.dismissTo('/(tabs)');
    } catch (e) {
      setError(errorText(e));
    } finally {
      setOpening(false);
    }
  }

  return (
    <Screen title={t('workspace.title')} {...(current ? { onBack: () => router.back() } : {})}>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {isPlatform ? <ListRow title={t('workspace.platform')} caption={t('workspace.platformHint')} onPress={() => void choose(() => Promise.resolve(PLATFORM))} /> : null}
      {firms.map((f) => (
        <ListRow key={f.scopeId} title={f.name} caption={t('workspace.firm')} onPress={() => void choose(() => Promise.resolve({ kind: 'firm', id: f.scopeId ?? '', name: f.name }))} />
      ))}
      <Txt as="heading">{t('workspace.companies')}</Txt>
      <Field label={t('workspace.search')} value={search} onChangeText={setSearch} autoCorrect={false} />
      {companies.isPending || opening ? (
        <Loading />
      ) : companies.isError ? (
        <Failed error={companies.error} onRetry={() => void companies.refetch()} />
      ) : rows.length === 0 ? (
        <Empty>{term ? t('state.empty') : t('workspace.none')}</Empty>
      ) : (
        rows.map((c) => (
          <ListRow
            key={c.id}
            title={c.name}
            {...(c.gstin ? { caption: c.gstin } : {})}
            onPress={() =>
              void choose(async () => {
                const company = await openCompany(c.id);
                return { kind: 'company', id: company.id, name: company.name };
              })
            }
          />
        ))
      )}
      {companies.hasNextPage ? <Button kind="secondary" label={t('actions.loadMore')} busy={companies.isFetchingNextPage} onPress={() => void companies.fetchNextPage()} /> : null}
      {current ? null : <Button kind="plain" label={t('actions.signOut')} onPress={() => void signOut()} />}
    </Screen>
  );
}
