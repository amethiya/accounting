import type { SignOffView } from '@books/shared';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';

import { signOffTitle, signOffTone } from '../features/signOffs/text';
import { listSignOffs } from '../shared/api/endpoints';
import { signOffText, useT } from '../shared/i18n';
import { formatDate } from '../shared/lib/dates';
import { useWorkspaceKey } from '../shared/session/useAccess';
import { useBack } from '../shared/session/useBack';
import { Chip, Empty, Failed, ListRow, Loading, Screen, Txt } from '../shared/ui';

function Item({ item }: { item: SignOffView }) {
  const { t, language } = useT();
  const router = useRouter();
  const sent = t('signOffs.sentBy', { name: item.requestedByName, when: formatDate(item.requestedAt) });
  return (
    <ListRow
      title={signOffTitle(item, language)}
      caption={item.status === 'waiting' && item.dueOn ? `${sent}\n${t('signOffs.answerBy', { date: formatDate(item.dueOn) })}` : sent}
      chips={<Chip tone={signOffTone[item.status]} label={signOffText('status', item.status)} />}
      onPress={() => router.push({ pathname: '/sign-off/[id]', params: { id: item.id } })}
    />
  );
}

export default function SignOffs() {
  const { t } = useT();
  const back = useBack();
  const key = useWorkspaceKey();
  const list = useQuery({ queryKey: [...key, 'signOffs', 'all'], queryFn: ({ signal }) => listSignOffs(undefined, signal) });
  const waiting = list.data?.data.filter((s) => s.status === 'waiting') ?? [];
  const before = list.data?.data.filter((s) => s.status !== 'waiting') ?? [];
  return (
    <Screen title={t('signOffs.title')} onBack={back} onRefresh={() => void list.refetch()} refreshing={list.isRefetching}>
      {list.isPending ? (
        <Loading />
      ) : list.isError ? (
        <Failed error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <>
          {waiting.length === 0 ? <Empty>{t('signOffs.none')}</Empty> : waiting.map((s) => <Item key={s.id} item={s} />)}
          {before.length > 0 ? <Txt as="heading">{t('signOffs.before')}</Txt> : null}
          {before.map((s) => (
            <Item key={s.id} item={s} />
          ))}
        </>
      )}
    </Screen>
  );
}
