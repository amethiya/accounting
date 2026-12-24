import { PORTAL_REASON_MAX } from '@books/shared';
import type { PortalStatusBody } from '@books/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Image } from 'react-native';

import { periodText } from '../../features/alerts/sentence';
import { paperInLists, paperTone } from '../../features/papers/papers';
import { markPapers, paperFile, removePaper } from '../../shared/api/endpoints';
import { errorText, useT } from '../../shared/i18n';
import { formatDateTime } from '../../shared/lib/dates';
import { keepForViewing, openFile } from '../../shared/lib/files';
import { useAccess, useWorkspaceKey } from '../../shared/session/useAccess';
import { useBack } from '../../shared/session/useBack';
import { Button, Card, Chip, Choices, Empty, Failed, Field, Loading, Notice, Screen, Sheet, Txt } from '../../shared/ui';

const REASONS = ['blurred', 'pages', 'wrongMonth', 'password'] as const;

function Picture({ id, companyId, name }: { id: string; companyId: string | undefined; name: string }) {
  const key = useWorkspaceKey();
  const picture = useQuery({
    queryKey: [...key, 'paperPicture', id],
    queryFn: async () => keepForViewing(await paperFile(id, companyId), `${id}-${name}`),
    staleTime: Infinity,
  });
  if (picture.isPending) return <Loading />;
  if (picture.isError) return <Failed error={picture.error} onRetry={() => void picture.refetch()} />;
  return <Image accessibilityLabel={name} source={{ uri: picture.data }} resizeMode="contain" style={{ width: '100%', height: 440 }} />;
}

export default function PaperScreen() {
  const { t, language } = useT();
  const back = useBack('/(tabs)/papers');
  const key = useWorkspaceKey();
  const queryClient = useQueryClient();
  const { can } = useAccess();
  const { id } = useLocalSearchParams<{ id: string }>();
  // Kept as it was opened: once marked, the paper leaves the list it came from.
  const [paper] = useState(() => paperInLists(queryClient, id));
  const [sheet, setSheet] = useState<'again' | 'remove' | null>(null);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [status, setStatus] = useState(paper?.status);
  const [failure, setFailure] = useState<string | null>(null);

  const company = paper && 'company' in paper ? paper.company : undefined;
  const refresh = () => Promise.all([queryClient.invalidateQueries({ queryKey: [...key, 'papers'] }), queryClient.invalidateQueries({ queryKey: [...key, 'paperMonths'] })]);
  const failed = (error: unknown) => {
    setSheet(null);
    setFailure(errorText(error));
  };
  const mark = useMutation({
    mutationFn: (body: PortalStatusBody) => markPapers(body, company?.id),
    onMutate: () => setFailure(null),
    onSuccess: (_, body) => {
      setStatus(body.status);
      setSheet(null);
    },
    onError: failed,
    onSettled: refresh,
  });
  const remove = useMutation({
    mutationFn: () => removePaper(id),
    onSuccess: async () => {
      await refresh();
      back();
    },
    onError: failed,
  });
  const open = useMutation({
    mutationFn: async (file: { name: string; type: string }) => openFile(await paperFile(id, company?.id), file.name, file.type),
    onMutate: () => setFailure(null),
    onError: failed,
  });

  if (!paper || !status) {
    return (
      <Screen title={t('papers.title')} onBack={back}>
        <Empty>{t('papers.lost')}</Empty>
      </Screen>
    );
  }
  const accountant = can('portal.approve');
  const busy = mark.isPending;
  const askAgain = () => {
    if (reason.trim().length < 3) return setReasonError(t('papers.againForm.reasonMissing'));
    setReasonError(null);
    mark.mutate({ status: 'resend', ids: [id], reason: reason.trim() });
  };
  const changed = status !== paper.status;
  return (
    <Screen
      title={t(`papers.kind.${paper.kind}`)}
      subtitle={company?.name ?? periodText(paper.period, language)}
      onBack={back}
      footer={
        accountant ? (
          status === 'new' ? (
            <>
              <Button style={{ flex: 1 }} kind="secondary" label={t('papers.askAgain')} disabled={busy} onPress={() => setSheet('again')} />
              <Button style={{ flex: 1 }} label={t('papers.markDone')} busy={busy} onPress={() => mark.mutate({ status: 'done', ids: [id] })} />
            </>
          ) : (
            <Button style={{ flex: 1 }} kind="secondary" label={t('papers.reopen')} busy={busy} onPress={() => mark.mutate({ status: 'new', ids: [id] })} />
          )
        ) : null
      }
    >
      {failure ? <Notice tone="danger">{failure}</Notice> : null}
      {changed ? <Notice tone="success">{t(status === 'done' ? 'papers.markedDone' : status === 'resend' ? 'papers.asked' : 'papers.reopened')}</Notice> : null}
      <Card>
        <Txt as="heading">{paper.fileName}</Txt>
        <Chip tone={paperTone[status]} label={t(`papers.status.${accountant ? 'accountant' : 'customer'}.${status}`)} />
        <Txt as="small" color="textMuted">{t('papers.for', { month: periodText(paper.period, language) })}</Txt>
        <Txt as="small" color="textMuted">{`${t('papers.from', { name: paper.uploadedBy.name })}, ${formatDateTime(paper.createdAt)}`}</Txt>
        {paper.note ? <Txt>{t('papers.note', { note: paper.note })}</Txt> : null}
      </Card>
      {!changed && status === 'resend' && paper.statusReason ? <Notice tone="warning">{t('papers.reason', { reason: paper.statusReason })}</Notice> : null}
      {paper.contentType.startsWith('image/') ? <Picture id={id} companyId={company?.id} name={paper.fileName} /> : null}
      <Button kind="secondary" label={t('papers.open')} busy={open.isPending} onPress={() => open.mutate({ name: paper.fileName, type: paper.contentType })} />
      {'canRemove' in paper && paper.canRemove && !changed ? <Button kind="plain" label={t('papers.remove')} onPress={() => setSheet('remove')} /> : null}

      <Sheet open={sheet === 'again'} title={t('papers.askAgain')} busy={busy} onClose={() => setSheet(null)}>
        <Choices label={t('papers.againForm.common')} value={null} onChange={(r) => setReason(t(`papers.againForm.reason.${r}`))} options={REASONS.map((r) => ({ key: r, label: t(`papers.againForm.reason.${r}`) }))} />
        <Field label={t('papers.againForm.reasonLabel')} value={reason} onChangeText={setReason} error={reasonError} maxLength={PORTAL_REASON_MAX} multiline />
        <Button label={t('papers.againForm.submit')} busy={busy} onPress={askAgain} />
        <Button kind="plain" label={t('actions.cancel')} disabled={busy} onPress={() => setSheet(null)} />
      </Sheet>
      <Sheet open={sheet === 'remove'} title={t('papers.removeTitle')} busy={remove.isPending} onClose={() => setSheet(null)}>
        <Txt>{t('papers.removeBody')}</Txt>
        <Button kind="danger" label={t('papers.remove')} busy={remove.isPending} onPress={() => remove.mutate()} />
        <Button kind="plain" label={t('actions.cancel')} disabled={remove.isPending} onPress={() => setSheet(null)} />
      </Sheet>
    </Screen>
  );
}
