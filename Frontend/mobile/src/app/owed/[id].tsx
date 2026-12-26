import { REMINDER_BODY_MAX, REMINDER_SUBJECT_MAX, whatsappNumberOf, whatsappUrl } from '@books/shared';
import type { ReminderPreviewResponse } from '@books/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking } from 'react-native';

import { ApiError } from '../../shared/api/client';
import { getCustomer, reminderPreview, sendReminder, shareLink } from '../../shared/api/endpoints';
import { errorText, useT } from '../../shared/i18n';
import { formatDate, formatDateTime } from '../../shared/lib/dates';
import { formatMoney } from '../../shared/lib/money';
import { useWorkspaceKey } from '../../shared/session/useAccess';
import { useBack } from '../../shared/session/useBack';
import { useTheme } from '../../shared/theme';
import { Button, Card, Failed, Field, Loading, Notice, Row, Screen, SendIcon, Sheet, Tick, Txt } from '../../shared/ui';

/** A long list of links is a wall of text, so only the oldest ones are added. */
const LINKS = 5;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function ReminderForm({ preview, phone }: { preview: ReminderPreviewResponse; phone: string | null }) {
  const { t } = useT();
  const { colors } = useTheme();
  const key = useWorkspaceKey();
  const queryClient = useQueryClient();
  const [to, setTo] = useState(preview.to[0] ?? '');
  const [subject, setSubject] = useState(preview.suggested.subject);
  const [message, setMessage] = useState(preview.suggested.body);
  const [withLinks, setWithLinks] = useState(true);
  const [result, setResult] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [again, setAgain] = useState<string | null>(null);
  const invoices = preview.openItems.filter((i) => i.targetType === 'sales_invoice');
  const failed = (error: unknown) => setResult({ tone: 'danger', text: errorText(error) });

  const email = useMutation({
    mutationFn: (force: boolean) => sendReminder({ partyId: preview.partyId, to: [to.trim()], subject: subject.trim(), body: message.trim(), includeOpenItems: true, force }),
    onMutate: () => setResult(null),
    onSuccess: () => {
      setAgain(null);
      setResult({ tone: 'success', text: t('owed.emailed', { email: to.trim() }) });
    },
    onError: (error) => {
      if (error instanceof ApiError && error.reason === 'PAYMENT_REMINDER_TOO_SOON') return setAgain(String(error.params?.lastSentAt ?? ''));
      setAgain(null);
      return failed(error);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: [...key, 'owed'] }),
  });
  /** Opens the person's own WhatsApp with the text ready. They still press send there. */
  const whatsapp = useMutation({
    mutationFn: async () => {
      const links: string[] = [];
      if (withLinks) for (const i of invoices.slice(0, LINKS)) links.push(`${i.number ?? ''} ${formatMoney(i.balance)}: ${(await shareLink(i.targetId)).url}`);
      await Linking.openURL(whatsappUrl(whatsappNumberOf(phone), [message.trim(), ...links].join('\n\n')));
    },
    onMutate: () => setResult(null),
    onError: failed,
  });
  const busy = email.isPending || whatsapp.isPending;
  const sendEmail = () => {
    if (!EMAIL.test(to.trim())) return setResult({ tone: 'danger', text: t('owed.emailWrong') });
    if (!subject.trim() || !message.trim()) return setResult({ tone: 'danger', text: t('owed.textMissing') });
    email.mutate(false);
  };
  return (
    <>
      {result ? <Notice tone={result.tone}>{result.text}</Notice> : null}
      <Card>
        <Row label={t('owed.owes')} value={formatMoney(preview.totalDue)} strong />
        {preview.openItems.slice(0, 10).map((i) => (
          <Row key={i.targetId} label={`${i.number ?? ''}${i.dueDate ? `, ${t('bills.due', { date: formatDate(i.dueDate) })}` : ''}`} value={formatMoney(i.balance)} />
        ))}
        {preview.openItems.length > 10 ? <Txt as="small" color="textMuted">{t('owed.more', { count: preview.openItems.length - 10 })}</Txt> : null}
        {preview.lastSentAt ? <Txt as="small" color="textMuted">{t('owed.lastReminder', { date: formatDate(preview.lastSentAt) })}</Txt> : null}
      </Card>
      <Field label={t('owed.message')} value={message} onChangeText={setMessage} multiline maxLength={REMINDER_BODY_MAX} />
      <Txt as="heading">{t('owed.byWhatsapp')}</Txt>
      {invoices.length > 0 ? <Tick label={t('owed.withLinks', { count: Math.min(LINKS, invoices.length) })} checked={withLinks} disabled={busy} onChange={setWithLinks} /> : null}
      <Button label={t('owed.openWhatsapp')} icon={<SendIcon color={colors.primaryForeground} size={20} />} busy={whatsapp.isPending} disabled={busy || !message.trim()} onPress={() => whatsapp.mutate()} />
      <Txt as="heading">{t('owed.byEmail')}</Txt>
      <Field label={t('owed.email')} value={to} onChangeText={setTo} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} maxLength={254} />
      <Field label={t('owed.subject')} value={subject} onChangeText={setSubject} maxLength={REMINDER_SUBJECT_MAX} />
      <Button kind="secondary" label={t('owed.sendEmail')} busy={email.isPending} disabled={busy} onPress={sendEmail} />
      <Sheet open={again !== null} title={t('owed.againTitle')} busy={email.isPending} onClose={() => setAgain(null)}>
        <Txt>{t('owed.againBody', { when: again ? formatDateTime(again) : '' })}</Txt>
        <Button label={t('owed.againConfirm')} busy={email.isPending} onPress={() => email.mutate(true)} />
        <Button kind="plain" label={t('actions.cancel')} disabled={email.isPending} onPress={() => setAgain(null)} />
      </Sheet>
    </>
  );
}

/** A polite reminder to one customer: the wording is the company's own, and the person reads it before it goes. */
export default function Remind() {
  const { t } = useT();
  const back = useBack('/owed');
  const { id } = useLocalSearchParams<{ id: string }>();
  const key = useWorkspaceKey();
  const preview = useQuery({ queryKey: [...key, 'reminder', id], queryFn: ({ signal }) => reminderPreview(id, signal), staleTime: Infinity, gcTime: 0 });
  const customer = useQuery({ queryKey: [...key, 'customer', id], queryFn: ({ signal }) => getCustomer(id, signal) });
  return (
    <Screen title={preview.data?.partyName ?? t('owed.remind')} onBack={back}>
      {preview.isPending || customer.isLoading ? (
        <Loading />
      ) : preview.isError ? (
        <Failed error={preview.error} onRetry={() => void preview.refetch()} />
      ) : preview.data.openItems.length === 0 ? (
        <Notice tone="success">{t('owed.nothing')}</Notice>
      ) : (
        <ReminderForm preview={preview.data} phone={customer.data?.phone ?? null} />
      )}
    </Screen>
  );
}
