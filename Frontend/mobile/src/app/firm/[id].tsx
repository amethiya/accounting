import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Linking } from 'react-native';

import { healthTone, planTone } from '../../features/platform/tones';
import { adminFirm, setFirmStatus } from '../../shared/api/endpoints';
import { errorText, platformText, useT } from '../../shared/i18n';
import { formatDate } from '../../shared/lib/dates';
import { useWorkspaceKey } from '../../shared/session/useAccess';
import { useBack } from '../../shared/session/useBack';
import { Bars, Button, Card, Chip, Failed, ListRow, Loading, Notice, Row, Screen, Sheet, Txt } from '../../shared/ui';

export default function FirmScreen() {
  const { t } = useT();
  const router = useRouter();
  const back = useBack('/(tabs)/firms');
  const { id } = useLocalSearchParams<{ id: string }>();
  const key = useWorkspaceKey();
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState(false);
  const query = useQuery({ queryKey: [...key, 'firm', id], queryFn: ({ signal }) => adminFirm(id, signal) });
  const change = useMutation({
    mutationFn: (status: 'active' | 'suspended') => setFirmStatus(id, status),
    onSettled: () => {
      setAsking(false);
      return queryClient.invalidateQueries({ queryKey: key });
    },
  });
  const firm = query.data;
  const stopped = firm?.status === 'suspended';
  const most = Math.max(...(firm?.usage ?? []).map((u) => u.people), 1);
  const footer = !firm?.canChangeStatus ? null : stopped ? (
    <Button style={{ flex: 1 }} label={t('platform.allowFirm')} busy={change.isPending} onPress={() => change.mutate('active')} />
  ) : (
    <Button style={{ flex: 1 }} kind="danger" label={t('platform.stopFirm')} onPress={() => setAsking(true)} />
  );
  return (
    <Screen title={firm?.name ?? ''} onBack={back} onRefresh={() => void query.refetch()} refreshing={query.isRefetching} footer={footer}>
      {change.isError ? <Notice tone="danger">{errorText(change.error)}</Notice> : null}
      {change.isSuccess ? <Notice tone="success">{t(change.variables === 'active' ? 'platform.firmAllowed' : 'platform.firmStopped', { name: firm?.name ?? '' })}</Notice> : null}
      {query.isPending ? (
        <Loading />
      ) : query.isError ? (
        <Failed error={query.error} onRetry={() => void query.refetch()} />
      ) : firm ? (
        <>
          <Card>
            {firm.health ? <Chip tone={healthTone[firm.health]} label={platformText(`health.${firm.health}`)} /> : null}
            <Row label={t('platform.clientsLabel')} value={String(firm.clientCount)} />
            <Row label={t('platform.team')} value={String(firm.teamCount)} />
            {firm.lastActiveOn ? <Row label={t('platform.lastUsedLabel')} value={formatDate(firm.lastActiveOn)} /> : null}
            <Row label={t('platform.joined')} value={formatDate(firm.createdAt)} />
          </Card>
          {firm.owner ? <ListRow title={firm.owner.fullName} caption={`${t('platform.owner')}\n${firm.owner.email}`} onPress={() => void Linking.openURL(`mailto:${firm.owner?.email ?? ''}`)} /> : null}
          {firm.plan ? (
            <ListRow
              title={firm.plan.planName}
              caption={t('platform.plan')}
              chips={<Chip tone={planTone[firm.plan.state]} label={platformText(`state.${firm.plan.state}`)} />}
              onPress={() => router.push({ pathname: '/plan/[id]', params: { id: firm.plan?.subscriptionId ?? '' } })}
            />
          ) : firm.visible.plans ? (
            <Txt as="small" color="textMuted">{t('platform.noPlan')}</Txt>
          ) : null}
          {firm.usage && firm.usage.length > 0 ? (
            <Card>
              <Txt as="heading">{t('platform.firmUses')}</Txt>
              <Bars rows={firm.usage.map((u) => ({ key: u.area, label: platformText(`area.${u.area}`), value: t('platform.people', { count: u.people }), part: u.people / most }))} />
            </Card>
          ) : null}
        </>
      ) : null}
      <Sheet open={asking} title={t('platform.stopFirmTitle', { name: firm?.name ?? '' })} busy={change.isPending} onClose={() => setAsking(false)}>
        <Txt>{t('platform.stopFirmBody')}</Txt>
        <Button kind="danger" label={t('platform.stopFirm')} busy={change.isPending} onPress={() => change.mutate('suspended')} />
        <Button kind="plain" label={t('actions.cancel')} disabled={change.isPending} onPress={() => setAsking(false)} />
      </Sheet>
    </Screen>
  );
}
