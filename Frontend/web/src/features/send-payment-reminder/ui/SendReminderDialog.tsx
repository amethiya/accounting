import { REMINDER_BODY_MAX, REMINDER_MAX_RECIPIENTS, REMINDER_SUBJECT_MAX } from '@books/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';

import { useInvalidatePaymentTracking } from '../../../entities/payment-tracking/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { paymentTrackingKeys, previewReminder, sendReminder } from '../../../shared/api/paymentTracking.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { useSession } from '../../../shared/hooks/useSession.js';
import { translateApiError, useAppTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { formatRelative } from '../../../shared/lib/relativeTime.js';
import {
  Alert,
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Input,
  Label,
  Skeleton,
  Textarea,
  toast,
} from '../../../shared/ui/index.js';
import { readLastMessage, writeLastMessage } from '../model/lastMessage.js';
import { addRecipient } from '../model/recipients.js';

export interface SendReminderDialogProps {
  party: { id: string; name: string };
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Send a payment reminder (T-1727 D1): one email to one customer, with an optional table of what is open. The form starts
 * from the wording the company keeps in Settings (Q-RPT-02 A) or the built-in default, which the user reads and edits; what
 * is sent is exactly what is in the fields. Sending is a deliberate click; nothing is ever sent automatically.
 */
export function SendReminderDialog({ party, open, onOpenChange }: SendReminderDialogProps) {
  const { t, i18n } = useAppTranslation('reports');
  const companyKey = useCompanyKey();
  const { user, activeCompanyId } = useSession();
  const invalidate = useInvalidatePaymentTracking();
  const toId = useId();
  const [to, setTo] = useState<string[]>([]);
  const [toText, setToText] = useState('');
  const [toProblem, setToProblem] = useState<string | null>(null);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [includeOpenItems, setIncludeOpenItems] = useState(true);
  const [showProblems, setShowProblems] = useState(false);
  const [tooSoon, setTooSoon] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seeded = useRef(false);

  const preview = useQuery({
    queryKey: [...paymentTrackingKeys.all(companyKey), 'preview', party.id],
    queryFn: ({ signal }) => previewReminder(party.id, signal),
    enabled: open,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });

  // Seed the form once per opening, when the preview arrives.
  useEffect(() => {
    if (!open) {
      seeded.current = false;
      return;
    }
    if (seeded.current || !preview.data) return;
    seeded.current = true;
    setTo(preview.data.to);
    setSubject(preview.data.suggested.subject);
    setMessage(preview.data.suggested.body);
    setToText('');
    setToProblem(null);
    setIncludeOpenItems(true);
    setShowProblems(false);
    setTooSoon(false);
    setError(null);
  }, [open, preview.data]);

  const mutation = useMutation({ mutationFn: sendReminder });
  const busy = mutation.isPending;

  const commitTo = (): string[] => {
    if (toText.trim() === '') return to;
    const result = addRecipient(to, toText);
    if (!result.ok) {
      setToProblem(t(`reminders.send.to.${result.problem}`, { max: REMINDER_MAX_RECIPIENTS }));
      return to;
    }
    setTo(result.list);
    setToText('');
    setToProblem(null);
    return result.list;
  };

  const onToKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',' || e.key === ';') {
      e.preventDefault();
      commitTo();
    } else if (e.key === 'Backspace' && toText === '' && to.length > 0) {
      setTo(to.slice(0, -1));
    }
  };

  const last = readLastMessage(user?.id ?? null, activeCompanyId);

  async function submit(force: boolean) {
    setShowProblems(true);
    setError(null);
    const recipients = commitTo();
    const subjectOk = subject.trim().length > 0 && subject.trim().length <= REMINDER_SUBJECT_MAX;
    const messageOk = message.trim().length > 0 && message.trim().length <= REMINDER_BODY_MAX;
    if (recipients.length === 0 || !subjectOk || !messageOk) return;
    try {
      await mutation.mutateAsync({
        partyId: party.id,
        to: recipients,
        subject: subject.trim(),
        body: message.trim(),
        includeOpenItems,
        force,
      });
    } catch (e) {
      if (e instanceof ApiError && e.reason === 'PAYMENT_REMINDER_TOO_SOON') {
        setTooSoon(true);
        return;
      }
      setError(translateApiError(e));
      return;
    }
    writeLastMessage(user?.id ?? null, activeCompanyId, { subject: subject.trim(), message: message.trim() });
    toast({ tone: 'success', title: t('reminders.send.queued'), description: t('reminders.send.queuedBody', { party: party.name }) });
    void invalidate();
    onOpenChange(false);
  }

  const noRecipient = showProblems && to.length === 0;
  const toError = toProblem ?? (noRecipient ? t('reminders.send.to.required') : null);
  const items = preview.data?.openItems ?? [];

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="grid-cols-[minmax(0,1fr)] max-h-[100dvh] max-w-2xl overflow-y-auto max-sm:h-[100dvh] max-sm:w-screen max-sm:max-w-none max-sm:rounded-none">
        <DialogHeader>
          <DialogTitle>{t('reminders.send.title', { party: party.name })}</DialogTitle>
          <DialogDescription>{t('reminders.send.description')}</DialogDescription>
        </DialogHeader>

        {preview.isLoading ? (
          <div className="flex flex-col gap-3" aria-busy="true">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-32 w-full" />
          </div>
        ) : preview.error ? (
          <Alert tone="danger" title={translateApiError(preview.error)} />
        ) : preview.data ? (
          <div className="flex flex-col gap-4">
            {preview.data.lastSentAt ? (
              <p className="text-sm text-text-muted" data-testid="last-reminded">
                {t('reminders.send.lastReminded', { when: formatRelative(preview.data.lastSentAt, i18n.language) })}
              </p>
            ) : null}

            <div className="flex flex-col gap-1.5">
              <Label htmlFor={toId}>
                {t('reminders.send.to.label')}
                <span aria-hidden="true" className="text-danger"> *</span>
              </Label>
              <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-border-strong bg-surface px-2 py-1.5 focus-within:ring-2 focus-within:ring-ring">
                {to.map((address) => (
                  <span key={address} className="inline-flex max-w-full items-center gap-1 rounded-md bg-primary-subtle px-2 py-0.5 text-sm text-primary">
                    <span className="truncate">{address}</span>
                    <button
                      type="button"
                      aria-label={t('reminders.send.to.remove', { address })}
                      onClick={() => setTo(to.filter((a) => a !== address))}
                      className="rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <X aria-hidden="true" className="h-3.5 w-3.5" />
                    </button>
                  </span>
                ))}
                <input
                  id={toId}
                  aria-describedby={`${toId}-hint`}
                  aria-invalid={toError !== null}
                  type="email"
                  inputMode="email"
                  value={toText}
                  disabled={to.length >= REMINDER_MAX_RECIPIENTS}
                  placeholder={to.length === 0 ? t('reminders.send.to.placeholder') : ''}
                  onChange={(e) => {
                    setToText(e.target.value);
                    setToProblem(null);
                  }}
                  onKeyDown={onToKey}
                  onBlur={commitTo}
                  className="min-w-[10rem] flex-1 bg-transparent py-1 text-base text-text placeholder:text-text-subtle focus-visible:outline-none"
                />
              </div>
              <p id={`${toId}-hint`} className={toError ? 'text-sm text-danger' : 'text-sm text-text-muted'}>
                {toError ?? t('reminders.send.to.hint', { max: REMINDER_MAX_RECIPIENTS })}
              </p>
            </div>

            <FormField
              label={t('reminders.send.subject.label')}
              required
              {...(showProblems && subject.trim() === '' ? { error: t('reminders.send.subject.required') } : {})}
            >
              <Input value={subject} maxLength={REMINDER_SUBJECT_MAX} placeholder={t('reminders.send.subject.placeholder')} onChange={(e) => setSubject(e.target.value)} />
            </FormField>

            <FormField
              label={t('reminders.send.message.label')}
              required
              hint={t('reminders.send.message.hint', { count: message.length, max: REMINDER_BODY_MAX })}
              {...(showProblems && message.trim() === '' ? { error: t('reminders.send.message.required') } : {})}
            >
              <Textarea rows={7} value={message} maxLength={REMINDER_BODY_MAX} placeholder={t('reminders.send.message.placeholder')} onChange={(e) => setMessage(e.target.value)} />
            </FormField>

            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              <button
                type="button"
                onClick={() => {
                  setSubject(preview.data.suggested.subject);
                  setMessage(preview.data.suggested.body);
                }}
                className="rounded-sm text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t('reminders.send.useSuggested')}
              </button>
              {last ? (
                <button
                  type="button"
                  onClick={() => {
                    setSubject(last.subject);
                    setMessage(last.message);
                  }}
                  className="rounded-sm text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {t('reminders.send.useLast')}
                </button>
              ) : null}
            </div>

            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={includeOpenItems} onChange={(e) => setIncludeOpenItems(e.target.checked)} />
              {t('reminders.send.attach')}
            </label>

            {includeOpenItems ? (
              <section aria-label={t('reminders.send.itemsTitle')} className="overflow-hidden rounded-lg border border-border">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <caption className="sr-only">{t('reminders.send.itemsTitle')}</caption>
                    <thead className="bg-surface-muted text-xs uppercase tracking-wide text-text-muted">
                      <tr>
                        <th scope="col" className="px-3 py-2 text-left font-medium">{t('outstanding.col.number')}</th>
                        <th scope="col" className="px-3 py-2 text-left font-medium">{t('outstanding.col.date')}</th>
                        <th scope="col" className="px-3 py-2 text-left font-medium">{t('outstanding.col.dueDate')}</th>
                        <th scope="col" className="px-3 py-2 text-right font-medium">{t('outstanding.col.daysOverdue')}</th>
                        <th scope="col" className="px-3 py-2 text-right font-medium">{t('outstanding.col.balance')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {items.map((item) => (
                        <tr key={`${item.targetType}:${item.targetId}`}>
                          <td className="px-3 py-2">{item.number ?? '-'}</td>
                          <td className="whitespace-nowrap px-3 py-2 tabular-nums">{formatDate(item.date)}</td>
                          <td className="whitespace-nowrap px-3 py-2 tabular-nums">{item.dueDate ? formatDate(item.dueDate) : '-'}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{item.overdueDays > 0 ? item.overdueDays : '-'}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{formatMoney(item.balance)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t border-border-strong font-semibold">
                        <th scope="row" colSpan={4} className="px-3 py-2 text-left">{t('reminders.send.total')}</th>
                        <td className="px-3 py-2 text-right tabular-nums" data-testid="reminder-total">{formatMoney(preview.data.totalDue)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </section>
            ) : null}

            {tooSoon ? (
              <Alert
                tone="warning"
                title={t('reminders.send.tooSoonTitle')}
                description={
                  <span className="flex flex-col items-start gap-2">
                    <span>{t('reminders.send.tooSoonBody')}</span>
                    <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => void submit(true)}>
                      {t('reminders.send.sendAnyway')}
                    </Button>
                  </span>
                }
              />
            ) : null}
            {error ? <Alert tone="danger" title={error} /> : null}
          </div>
        ) : null}

        <DialogFooter>
          <Button type="button" variant="secondary" disabled={busy} onClick={() => onOpenChange(false)}>
            {t('reminders.send.cancel')}
          </Button>
          <Button type="button" disabled={busy || !preview.data} onClick={() => void submit(false)}>
            {busy ? t('reminders.send.sending') : t('reminders.send.submit')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
