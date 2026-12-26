import { noticeTax } from '@books/shared';
import type { NoticeTax } from '@books/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';

import { sendNoticeFiles } from '../features/notices/send';
import { Attach } from '../features/papers/Attach';
import { problemWith } from '../features/papers/papers';
import { useAttach } from '../features/papers/useAttach';
import { PickCompany } from '../features/workspace/PickCompany';
import { addNotice } from '../shared/api/endpoints';
import { errorText, noticeText, useT } from '../shared/i18n';
import { toIsoDate } from '../shared/lib/dates';
import { typedAmount } from '../shared/lib/money';
import { useSession } from '../shared/session/store';
import { useWorkspaceKey } from '../shared/session/useAccess';
import { useBack } from '../shared/session/useBack';
import { Button, Choices, DateField, Field, ListRow, Notice, Screen } from '../shared/ui';

/** A notice that came by post or on the tax site: a photo of it, what it is about, and by when to reply. */
export default function NewNotice() {
  const { t } = useT();
  const router = useRouter();
  const back = useBack('/notices');
  const key = useWorkspaceKey();
  const queryClient = useQueryClient();
  const firm = useSession((s) => s.workspace?.kind === 'firm');
  const [company, setCompany] = useState<{ id: string; name: string } | null>(null);
  const [tax, setTax] = useState<NoticeTax | null>(null);
  const [subject, setSubject] = useState('');
  const [receivedOn, setReceivedOn] = useState(toIsoDate(new Date()));
  const [replyBy, setReplyBy] = useState('');
  const [reference, setReference] = useState('');
  const [demand, setDemand] = useState('');
  const [tried, setTried] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /** Set once the notice itself is saved, so a photo that did not go through is sent again without a second notice. */
  const [saved, setSaved] = useState<string | null>(null);
  const { files, ...attach } = useAttach('notice', setProblem);

  const amount = demand.trim() ? typedAmount(demand) : null;
  const wrong = {
    subject: subject.trim() ? null : t('notices.subjectMissing'),
    receivedOn: receivedOn ? null : t('notices.dayMissing'),
    replyBy: !replyBy ? t('notices.dayMissing') : receivedOn && replyBy < receivedOn ? t('notices.replyByWrong') : null,
    demand: demand.trim() && !amount ? t('notices.demandWrong') : null,
  };
  const save = useMutation({
    mutationFn: async (chosen: NoticeTax) => {
      const id =
        saved ??
        (
          await addNotice(
            { tax: chosen, subject: subject.trim(), reference: reference.trim() || null, section: null, period: null, receivedOn, replyBy, demand: amount, handlerId: null, notes: null },
            company?.id,
          )
        ).id;
      setSaved(id);
      if (files.length > 0) await sendNoticeFiles(id, files, company?.id);
      return id;
    },
    onMutate: () => setProblem(null),
    onSuccess: (id) => router.replace({ pathname: '/notice/[id]', params: { id, ...(company ? { companyId: company.id } : {}) } }),
    onError: (error) => setProblem(errorText(error)),
    onSettled: () => queryClient.invalidateQueries({ queryKey: [...key, 'notices'] }),
  });
  function submit() {
    setTried(true);
    const wrongFile = files.length > 0 ? problemWith(files) : null;
    if (!tax) return setProblem(t('notices.taxMissing'));
    if (Object.values(wrong).some(Boolean)) return setProblem(t('notices.checkFields'));
    if (wrongFile) return setProblem(t(wrongFile.key, wrongFile.params));
    save.mutate(tax);
  }
  if (firm && !company) return <PickCompany title={t('notices.whose')} onBack={back} onPick={setCompany} />;
  const show = (text: string | null) => (tried ? text : null);
  return (
    <Screen title={t('notices.add')} onBack={back} footer={<Button style={{ flex: 1 }} label={t(saved ? 'notices.sendPhotos' : 'notices.save')} busy={save.isPending} onPress={submit} />}>
      {saved && problem ? <Notice tone="warning">{t('notices.savedWithoutPhotos')}</Notice> : null}
      {problem ? <Notice tone="danger">{problem}</Notice> : null}
      {company ? <ListRow title={company.name} caption={t('actions.change')} {...(saved || save.isPending ? {} : { onPress: () => setCompany(null) })} /> : null}
      <Attach files={files} {...attach} disabled={save.isPending} />
      {saved ? (
        <Button kind="secondary" label={t('notices.withoutPhotos')} disabled={save.isPending} onPress={() => router.replace({ pathname: '/notice/[id]', params: { id: saved, ...(company ? { companyId: company.id } : {}) } })} />
      ) : (
        <>
          <Choices label={t('notices.tax')} value={tax} onChange={setTax} options={noticeTax.options.map((k) => ({ key: k, label: noticeText(`tax.${k}`) }))} />
          <Field label={t('notices.subject')} hint={t('notices.subjectHint')} value={subject} onChangeText={setSubject} maxLength={200} error={show(wrong.subject)} />
          <DateField label={t('notices.replyBy')} hint={t('notices.replyByHint')} value={replyBy} onChange={setReplyBy} error={show(wrong.replyBy)} />
          <DateField label={t('notices.receivedOn')} value={receivedOn} onChange={setReceivedOn} error={show(wrong.receivedOn)} />
          <Field label={t('notices.reference')} hint={t('notices.optional')} value={reference} onChangeText={setReference} maxLength={80} autoCorrect={false} />
          <Field label={t('notices.demand')} hint={t('notices.optional')} value={demand} onChangeText={setDemand} keyboardType="decimal-pad" error={show(wrong.demand)} />
        </>
      )}
    </Screen>
  );
}
