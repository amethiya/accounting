import { portalPeriod, PORTAL_NOTE_MAX, portalUploadKind, PORTAL_UPLOAD_KINDS } from '@books/shared';
import type { PortalUploadKind } from '@books/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { Attach } from './Attach';
import { lastMonths, problemWith } from './papers';
import { useAttach } from './useAttach';
import { paperMonths } from '../../shared/api/endpoints';
import { errorText, useT } from '../../shared/i18n';
import { useSession } from '../../shared/session/store';
import { useWorkspaceKey } from '../../shared/session/useAccess';
import { Button, Choices, Field, Notice, Screen } from '../../shared/ui';
import { periodText } from '../alerts/sentence';
import { sendOrKeep } from '../outbox/outbox';

const SHOWN_MONTHS = 3;

/** `offline`: opened from the "no internet" screen, so nothing is asked of the server first. */
export function SendPapers({ onBack, asked = {}, offline = false }: { onBack: () => void; asked?: { kind?: string; month?: string }; offline?: boolean }) {
  const { t, language } = useT();
  const key = useWorkspaceKey();
  const queryClient = useQueryClient();
  const companyId = useSession((s) => s.workspace?.id ?? '');
  const [kind, setKind] = useState<PortalUploadKind | null>(portalUploadKind.safeParse(asked.kind).data ?? null);
  const [months, setMonths] = useState(() => {
    const shown = lastMonths(SHOWN_MONTHS);
    const month = portalPeriod.safeParse(asked.month).data;
    return month && !shown.includes(month) ? [...shown, month] : shown;
  });
  const [month, setMonth] = useState(() => portalPeriod.safeParse(asked.month).data ?? months[0] ?? '');
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const { files, clear, ...attach } = useAttach('send', setProblem);

  const accountant = useQuery({ queryKey: [...key, 'paperMonths'], queryFn: ({ signal }) => paperMonths(signal), enabled: !offline }).data?.accountant;
  const send = useMutation({
    mutationFn: (chosen: PortalUploadKind) => sendOrKeep({ kind: 'papers', companyId, files, fields: { kind: chosen, period: month, ...(note.trim() ? { note: note.trim() } : {}) } }),
    onMutate: () => setProblem(null),
    onSuccess: () => {
      clear();
      setNote('');
    },
    onError: (error) => setProblem(errorText(error)),
    onSettled: () => Promise.all([queryClient.invalidateQueries({ queryKey: [...key, 'papers'] }), queryClient.invalidateQueries({ queryKey: [...key, 'paperMonths'] })]),
  });

  function submit() {
    if (!kind) return setProblem(t('send.kindMissing'));
    const wrong = problemWith(files);
    if (wrong) return setProblem(t(wrong.key, wrong.params));
    send.mutate(kind);
  }

  const result = send.data;
  if (result === null) {
    return (
      <Screen title={t('send.title')} onBack={onBack}>
        <Notice tone="info" title={t('outbox.keptTitle')}>{t('outbox.kept')}</Notice>
        <Button label={t('send.more')} onPress={() => send.reset()} />
        <Button kind="secondary" label={t('actions.back')} onPress={onBack} />
      </Screen>
    );
  }
  if (result) {
    return (
      <Screen title={t('send.title')} onBack={onBack}>
        {result.files.length > 0 ? <Notice tone="success">{t('send.done', { count: result.files.length })}</Notice> : null}
        {result.duplicates.length > 0 ? <Notice tone="info">{result.files.length > 0 ? t('send.duplicates', { count: result.duplicates.length }) : t('send.allDuplicates')}</Notice> : null}
        <Button label={t('send.more')} onPress={() => send.reset()} />
        <Button kind="secondary" label={t('actions.back')} onPress={onBack} />
      </Screen>
    );
  }
  return (
    <Screen
      title={t('send.title')}
      subtitle={accountant ? t('send.goesTo', { accountant }) : t('send.kept')}
      onBack={onBack}
      footer={<Button style={{ flex: 1 }} label={files.length > 0 ? t('send.submit', { count: files.length }) : t('send.title')} busy={send.isPending} onPress={submit} />}
    >
      {send.isPending ? <Notice tone="info">{t('outbox.leave')}</Notice> : null}
      {problem ? <Notice tone="danger">{problem}</Notice> : null}
      <Choices label={t('send.kindLabel')} value={kind} onChange={setKind} options={PORTAL_UPLOAD_KINDS.map((k) => ({ key: k, label: t(`papers.kind.${k}`) }))} />
      <Choices label={t('send.monthLabel')} value={month} onChange={setMonth} options={months.map((m) => ({ key: m, label: periodText(m, language) }))} />
      {months.length < 12 ? <Button kind="plain" label={t('send.earlier')} onPress={() => setMonths([...new Set([...lastMonths(12), month])])} /> : null}
      <Attach files={files} {...attach} disabled={send.isPending} />
      <Field label={t('send.noteLabel')} hint={t('send.noteHint')} value={note} onChangeText={setNote} maxLength={PORTAL_NOTE_MAX} multiline />
    </Screen>
  );
}
