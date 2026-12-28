import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Switch, View } from 'react-native';

import { listDocuments, partyOf, settlementTone, shownStatus, statusEnum, statusTone } from '../../features/documents/kinds';
import type { DocumentKind } from '../../features/documents/kinds';
import { enumText, useT } from '../../shared/i18n';
import { formatDate } from '../../shared/lib/dates';
import { formatMoney } from '../../shared/lib/money';
import { useDebounced } from '../../shared/lib/useDebounced';
import { useSession } from '../../shared/session/store';
import { mayBill, maySeeOwed } from '../../shared/session/tabs';
import { useAccess, useWorkspaceKey } from '../../shared/session/useAccess';
import { useReload } from '../../shared/session/useReload';
import { useTheme } from '../../shared/theme';
import { Button, Chip, Empty, Failed, Field, ListRow, Loading, Screen, Segments, Txt } from '../../shared/ui';

function DocumentList({ kind }: { kind: DocumentKind }) {
  const { t } = useT();
  const { colors } = useTheme();
  const router = useRouter();
  const key = useWorkspaceKey();
  const [search, setSearch] = useState('');
  const [overdue, setOverdue] = useState(false);
  const term = useDebounced(search.trim());
  const list = useInfiniteQuery({
    queryKey: [...key, 'documents', kind, term, overdue],
    queryFn: ({ pageParam, signal }) => listDocuments(kind, { search: term, overdue, page: pageParam }, signal),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
    placeholderData: keepPreviousData,
  });
  const rows = list.data?.pages.flatMap((p) => p.data) ?? [];
  return (
    <>
      <Field label={t('bills.search')} value={search} onChangeText={setSearch} autoCorrect={false} />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }}>
        <Txt>{t('bills.overdueOnly')}</Txt>
        <Switch accessibilityLabel={t('bills.overdueOnly')} value={overdue} onValueChange={setOverdue} trackColor={{ true: colors.primary, false: colors.borderStrong }} />
      </View>
      {list.isPending ? (
        <Loading />
      ) : list.isError ? (
        <Failed error={list.error} onRetry={() => void list.refetch()} />
      ) : rows.length === 0 ? (
        <Empty>{t(kind === 'bill' ? 'bills.noBills' : 'bills.noInvoices')}</Empty>
      ) : (
        rows.map((d) => {
          const status = shownStatus(d);
          const paid = d.settlement;
          return (
            <ListRow
              key={d.id}
              title={partyOf(d)}
              amount={formatMoney(d.grandTotal)}
              caption={[d.number ?? t('bills.draft'), d.dueDate ? t('bills.due', { date: formatDate(d.dueDate) }) : t('bills.noDue')].join(' · ')}
              chips={
                paid ? (
                  <>
                    <Chip label={enumText('settlementStatus', paid.status)} tone={settlementTone[paid.status]} />
                    {paid.status === 'partly_paid' ? <Chip label={t('bills.left', { amount: formatMoney(paid.balance) })} /> : null}
                  </>
                ) : (
                  <Chip label={enumText(statusEnum(kind), status)} tone={statusTone(status)} />
                )
              }
              onPress={() => router.push({ pathname: '/document/[kind]/[id]', params: { kind, id: d.id } })}
            />
          );
        })
      )}
      {list.hasNextPage ? <Button kind="secondary" label={t('actions.loadMore')} busy={list.isFetchingNextPage} onPress={() => void list.fetchNextPage()} /> : null}
    </>
  );
}

export default function Bills() {
  const { t } = useT();
  const reload = useReload('documents');
  const router = useRouter();
  const firm = useSession((s) => s.workspace?.kind === 'firm');
  const { can, isPending } = useAccess();
  const [picked, setPicked] = useState<DocumentKind>('bill');
  const allowed: DocumentKind[] = [...(can('purchase.view') ? (['bill'] as const) : []), ...(can('sales.view') ? (['invoice'] as const) : [])];
  const kind = allowed.includes(picked) ? picked : allowed[0];
  return (
    <Screen inTabs title={t('tabs.bills')} {...reload}>
      {firm ? (
        <>
          <Empty>{t('workspace.pickCompany')}</Empty>
          <Button label={t('workspace.choose')} onPress={() => router.push('/workspace')} />
        </>
      ) : isPending ? (
        <Loading />
      ) : kind ? (
        <>
          {allowed.length > 1 ? (
            <Segments value={kind} onChange={setPicked} options={[{ key: 'bill', label: t('bills.toPay') }, { key: 'invoice', label: t('bills.toCollect') }]} />
          ) : null}
          {kind === 'invoice' && mayBill(can) ? <Button label={t('newBill.title')} onPress={() => router.push('/new-bill')} /> : null}
          {kind === 'invoice' && maySeeOwed(can) ? <Button kind="secondary" label={t('owed.title')} onPress={() => router.push('/owed')} /> : null}
          <DocumentList key={kind} kind={kind} />
        </>
      ) : (
        <Empty>{t('account.noAccess')}</Empty>
      )}
    </Screen>
  );
}
