import type { NoticeDetail } from '@books/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { NoticeState } from '../../features/notices/NoticeState';
import { sendNoticeFiles } from '../../features/notices/send';
import { Attach } from '../../features/papers/Attach';
import { problemWith } from '../../features/papers/papers';
import { useAttach } from '../../features/papers/useAttach';
import { getNotice, noticeFile, replyNotice } from '../../shared/api/endpoints';
import { errorText, noticeText, useT } from '../../shared/i18n';
import { formatDate, toIsoDate } from '../../shared/lib/dates';
import { openFile } from '../../shared/lib/files';
import { formatMoney } from '../../shared/lib/money';
import { useAccess, useWorkspaceKey } from '../../shared/session/useAccess';
import { useBack } from '../../shared/session/useBack';
import { Button, Card, DateField, Failed, Field, ListRow, Loading, Notice, Row, Screen, Sheet, Txt } from '../../shared/ui';

function ReplyForm({ notice, companyId, onClose }: { notice: NoticeDetail; companyId: string | undefined; onClose: () => void }) {
  const { t } = useT();
  const key = useWorkspaceKey();
  const queryClient = useQueryClient();
  const today = toIsoDate(new Date());
  const [repliedOn, setRepliedOn] = useState(today);
  const [reply, setReply] = useState('');
  const [reference, setReference] = useState('');
  const [tried, setTried] = useState(false);
  const wrongDay = repliedOn === '' || repliedOn < notice.receivedOn || repliedOn > today;
  const save = useMutation({
    mutationFn: () => replyNotice(notice.id, { repliedOn, reply: reply.trim(), replyReference: reference.trim() || null, version: notice.version }, companyId),
    onSuccess: onClose,
    onSettled: () => queryClient.invalidateQueries({ queryKey: [...key] }),
  });
  return (
    <Sheet open title={t('notices.reply')} busy={save.isPending} onClose={onClose}>
      <Txt>{t('notices.replyBody')}</Txt>
      <DateField label={t('notices.repliedOn')} value={repliedOn} onChange={setRepliedOn} error={tried && wrongDay ? t('notices.repliedOnWrong') : null} />
      <Field label={t('notices.replyText')} value={reply} onChangeText={setReply} multiline maxLength={10_000} error={tried && !reply.trim() ? t('notices.replyMissing') : null} />
      <Field label={t('notices.replyReference')} hint={t('notices.optional')} value={reference} onChangeText={setReference} maxLength={80} />
      {save.isError ? <Notice tone="danger">{errorText(save.error)}</Notice> : null}
      <Button
        label={t('notices.reply')}
        busy={save.isPending}
        onPress={() => {
          setTried(true);
          if (!wrongDay && reply.trim()) save.mutate();
        }}
      />
      <Button kind="plain" label={t('actions.cancel')} disabled={save.isPending} onPress={onClose} />
    </Sheet>
  );
}

export default function NoticeScreen() {
  const { t } = useT();
  const back = useBack('/notices');
  const { id, companyId } = useLocalSearchParams<{ id: string; companyId?: string }>();
  const key = useWorkspaceKey();
  const queryClient = useQueryClient();
  const { can } = useAccess();
  const [replying, setReplying] = useState(false);
  const [adding, setAdding] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { files, clear, ...attach } = useAttach('notice', setProblem);
  const query = useQuery({ queryKey: [...key, 'notice', id], queryFn: ({ signal }) => getNotice(id, companyId, signal) });
  const open = useMutation({
    mutationFn: async (file: NoticeDetail['files'][number]) => openFile(await noticeFile(id, file.id, companyId), file.fileName, file.contentType),
    onMutate: () => setProblem(null),
    onError: (error) => setProblem(errorText(error)),
  });
  const upload = useMutation({
    mutationFn: () => sendNoticeFiles(id, files, companyId),
    onMutate: () => setProblem(null),
    onSuccess: () => {
      clear();
      setAdding(false);
    },
    onError: (error) => setProblem(errorText(error)),
    onSettled: () => queryClient.invalidateQueries({ queryKey: [...key] }),
  });
  const send = () => {
    const wrong = problemWith(files);
    if (wrong) return setProblem(t(wrong.key, wrong.params));
    upload.mutate();
  };
  const n = query.data;
  const mayEdit = can('gst.edit') && n?.status !== 'closed';
  return (
    <Screen
      title={n?.subject ?? ''}
      onBack={back}
      onRefresh={() => void query.refetch()}
      refreshing={query.isRefetching}
      footer={mayEdit && n?.status === 'open' ? <Button style={{ flex: 1 }} label={t('notices.reply')} onPress={() => setReplying(true)} /> : null}
    >
      {problem ? <Notice tone="danger">{problem}</Notice> : null}
      {query.isPending ? (
        <Loading />
      ) : query.isError ? (
        <Failed error={query.error} onRetry={() => void query.refetch()} />
      ) : n ? (
        <>
          <Card>
            <NoticeState notice={n} />
            <Row label={t('notices.replyBy')} value={formatDate(n.replyBy)} strong />
            <Row label={t('notices.tax')} value={noticeText(`tax.${n.tax}`)} />
            <Row label={t('notices.receivedOn')} value={formatDate(n.receivedOn)} />
            {n.reference ? <Row label={t('notices.reference')} value={n.reference} /> : null}
            {n.section ? <Row label={t('notices.section')} value={n.section} /> : null}
            {n.period ? <Row label={t('notices.period')} value={n.period} /> : null}
            {n.demand ? <Row label={t('notices.demand')} value={formatMoney(n.demand)} /> : null}
            {n.handler ? <Row label={t('notices.handler')} value={n.handler.name} /> : null}
            {n.notes ? <Txt as="small">{n.notes}</Txt> : null}
          </Card>
          {n.reply ? (
            <Card>
              <Txt as="heading">{t('notices.replied')}</Txt>
              {n.repliedOn ? <Row label={t('notices.repliedOn')} value={formatDate(n.repliedOn)} /> : null}
              {n.replyReference ? <Row label={t('notices.replyReference')} value={n.replyReference} /> : null}
              <Txt as="small">{n.reply}</Txt>
            </Card>
          ) : null}
          <Txt as="heading">{t('notices.papers')}</Txt>
          {n.files.length === 0 ? <Txt as="small" color="textMuted">{t('notices.noPapers')}</Txt> : null}
          {n.files.map((f) => (
            <ListRow key={f.id} title={f.fileName} caption={noticeText(`fileKind.${f.kind}`)} onPress={() => open.mutate(f)} />
          ))}
          {mayEdit && !adding ? <Button kind="secondary" label={t('notices.addPapers')} onPress={() => setAdding(true)} /> : null}
          {adding ? (
            <>
              <Attach files={files} {...attach} disabled={upload.isPending} />
              {files.length > 0 ? <Button label={t('send.submit', { count: files.length })} busy={upload.isPending} onPress={send} /> : null}
            </>
          ) : null}
          <Txt as="small" color="textMuted">{t('notices.byYourself')}</Txt>
          {replying ? <ReplyForm notice={n} companyId={companyId} onClose={() => setReplying(false)} /> : null}
        </>
      ) : null}
    </Screen>
  );
}
