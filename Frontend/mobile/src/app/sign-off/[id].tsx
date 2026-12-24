import { SIGN_OFF_TEXT_MAX } from '@books/shared';
import type { SignOffDetailView } from '@books/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { Figures } from '../../features/signOffs/Figures';
import { signOffTitle, signOffTone } from '../../features/signOffs/text';
import { approveSignOff, askSignOffChanges, getSignOff } from '../../shared/api/endpoints';
import { errorText, signOffText, useT } from '../../shared/i18n';
import { formatDate, formatDateTime } from '../../shared/lib/dates';
import { useWorkspaceKey } from '../../shared/session/useAccess';
import { useBack } from '../../shared/session/useBack';
import { Button, Card, Chip, Failed, Field, Loading, Notice, Screen, Sheet, Tick, Txt } from '../../shared/ui';

/** Who answered, when, and whether that answer still counts. */
function Outcome({ item }: { item: SignOffDetailView }) {
  const { t } = useT();
  const name = item.decidedByName ?? '';
  const when = item.decidedAt ? formatDateTime(item.decidedAt) : '';
  if (item.status === 'approved') return <Notice tone="success" title={t('signOffs.outcome.approved', { name, when })}>{t('signOffs.outcome.approvedHint')}</Notice>;
  if (item.status === 'changes_asked') return <Notice tone="warning" title={t('signOffs.outcome.changes_asked', { name, when })}>{item.decisionNote ?? ''}</Notice>;
  if (item.status === 'outdated') return <Notice tone="warning" title={item.approvalVoid ? t('signOffs.outcome.void', { name, when }) : t('signOffs.outcome.outdated')}>{t('signOffs.outcome.outdatedHint')}</Notice>;
  if (item.status === 'cancelled') return <Notice tone="info">{t('signOffs.outcome.cancelled', { ended: item.endedAt ? formatDateTime(item.endedAt) : '' })}</Notice>;
  return null;
}

export default function SignOffScreen() {
  const { t, language } = useT();
  const back = useBack();
  const key = useWorkspaceKey();
  const queryClient = useQueryClient();
  const { id, companyId } = useLocalSearchParams<{ id: string; companyId?: string }>();
  const [checked, setChecked] = useState(false);
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const itemKey = [...key, 'signOffs', id];
  const detail = useQuery({ queryKey: itemKey, queryFn: ({ signal }) => getSignOff(id, companyId, signal) });
  const answered = (text: string) => (next: SignOffDetailView) => {
    queryClient.setQueryData(itemKey, next);
    setMessage({ tone: 'success', text });
    setAsking(false);
  };
  const failed = (error: unknown) => {
    setAsking(false);
    setMessage({ tone: 'danger', text: errorText(error) });
  };
  // The figures may have changed meanwhile, so the screen always ends on what the server has.
  const settled = () => queryClient.invalidateQueries({ queryKey: [...key, 'signOffs'] });
  const approve = useMutation({ mutationFn: () => approveSignOff(id, companyId), onSuccess: answered(t('signOffs.decide.approved')), onError: failed, onSettled: settled });
  const change = useMutation({ mutationFn: () => askSignOffChanges(id, note.trim(), companyId), onSuccess: answered(t('signOffs.changes.done')), onError: failed, onSettled: settled });
  const item = detail.data;
  const status = item ? signOffText('status', item.status) : '';
  const busy = approve.isPending || change.isPending;
  const submitChange = () => {
    if (note.trim().length < 3) return setNoteError(t('tasks.tooShort', { min: 3 }));
    setNoteError(null);
    change.mutate();
  };
  return (
    <Screen
      title={item ? signOffTitle(item, language) : ''}
      {...(item ? { subtitle: item.company.name } : {})}
      onBack={back}
      footer={
        item?.can.decide ? (
          <>
            <Button style={{ flex: 1 }} kind="secondary" label={t('signOffs.decide.wrong')} disabled={busy} onPress={() => setAsking(true)} />
            <Button style={{ flex: 1 }} label={t('signOffs.decide.approve')} disabled={!checked || busy} busy={approve.isPending} onPress={() => approve.mutate()} />
          </>
        ) : null
      }
    >
      {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
      {detail.isPending ? (
        <Loading />
      ) : detail.isError ? (
        <Failed error={detail.error} onRetry={() => void detail.refetch()} />
      ) : item ? (
        <>
          <Card>
            <Chip tone={signOffTone[item.status]} label={status} />
            <Txt as="small" color="textMuted">{t('signOffs.covers', { from: formatDate(item.dateFrom), to: formatDate(item.dateTo) })}</Txt>
            <Txt as="small" color="textMuted">{t('signOffs.sentBy', { name: item.requestedByName, when: formatDate(item.requestedAt) })}</Txt>
            {item.dueOn && item.status === 'waiting' ? <Txt style={{ fontWeight: '600' }}>{t('signOffs.answerBy', { date: formatDate(item.dueOn) })}</Txt> : null}
            {item.message ? <Txt>{item.message}</Txt> : null}
          </Card>
          <Outcome item={item} />
          {item.can.decide ? <Txt>{t('signOffs.read')}</Txt> : null}
          <Figures figures={item.figures} />
          {item.can.decide ? (
            <Card>
              <Txt as="heading">{t('signOffs.decide.title')}</Txt>
              <Tick label={t('signOffs.decide.checked')} checked={checked} disabled={busy} onChange={setChecked} />
              <Txt as="small" color="textMuted">{t('signOffs.decide.description')}</Txt>
            </Card>
          ) : null}
          <Sheet open={asking} title={t('signOffs.changes.title')} busy={busy} onClose={() => setAsking(false)}>
            <Txt>{t('signOffs.changes.description', { firm: item.firmName })}</Txt>
            <Field label={t('signOffs.changes.label')} value={note} onChangeText={setNote} error={noteError} maxLength={SIGN_OFF_TEXT_MAX} multiline />
            <Button label={t('signOffs.changes.submit')} busy={change.isPending} onPress={submitChange} />
            <Button kind="plain" label={t('actions.cancel')} disabled={busy} onPress={() => setAsking(false)} />
          </Sheet>
        </>
      ) : null}
    </Screen>
  );
}
