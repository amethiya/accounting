import { REMINDER_BODY_MAX, REMINDER_SUBJECT_MAX } from '@books/shared';
import type { LocaleCode } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { useInvalidatePaymentTracking, useReminderTemplate } from '../../../entities/payment-tracking/index.js';
import { putReminderTemplate, resetReminderTemplate } from '../../../shared/api/paymentTracking.js';
import { translateApiError, useAppTranslation } from '../../../shared/i18n/index.js';
import {
  Alert,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Input,
  SegmentedControl,
  Skeleton,
  Textarea,
  toast,
} from '../../../shared/ui/index.js';

export interface ReminderTemplateDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * The company's reminder wording, one per language (Q-RPT-02 A, T-1712 template endpoints). It is only where the reminder form
 * starts: the sender reads and edits it, and nothing is sent automatically. Saving needs `settings.edit` on the server.
 */
export function ReminderTemplateDialog({ open, onOpenChange }: ReminderTemplateDialogProps) {
  const { t, i18n } = useAppTranslation('reports');
  const invalidate = useInvalidatePaymentTracking();
  const [locale, setLocale] = useState<LocaleCode>(i18n.language === 'hi' ? 'hi' : 'en');
  const template = useReminderTemplate(locale, open);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (template.data) {
      setSubject(template.data.subject);
      setBody(template.data.body);
      setError(null);
    }
  }, [template.data]);

  const save = useMutation({ mutationFn: () => putReminderTemplate({ locale, subject: subject.trim(), body: body.trim() }) });
  const reset = useMutation({ mutationFn: () => resetReminderTemplate(locale) });
  const busy = save.isPending || reset.isPending;
  const valid = subject.trim() !== '' && body.trim() !== '';

  async function run(kind: 'save' | 'reset') {
    setError(null);
    try {
      if (kind === 'save') await save.mutateAsync();
      else await reset.mutateAsync();
    } catch (e) {
      setError(translateApiError(e));
      return;
    }
    toast({ tone: 'success', title: kind === 'save' ? t('reminders.template.saved') : t('reminders.template.resetDone') });
    await invalidate();
    await template.refetch();
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="grid-cols-[minmax(0,1fr)] max-h-[100dvh] max-w-2xl overflow-y-auto max-sm:h-[100dvh] max-sm:w-screen max-sm:max-w-none max-sm:rounded-none">
        <DialogHeader>
          <DialogTitle>{t('reminders.template.title')}</DialogTitle>
          <DialogDescription>{t('reminders.template.description')}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <SegmentedControl
            aria-label={t('reminders.template.language')}
            options={[
              { value: 'en', label: 'English' },
              { value: 'hi', label: 'हिन्दी' },
            ]}
            value={locale}
            onValueChange={(v) => setLocale(v === 'hi' ? 'hi' : 'en')}
          />
          {template.isLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : template.error ? (
            <Alert tone="danger" title={translateApiError(template.error)} />
          ) : template.data ? (
            <>
              {template.data.isDefault ? <Alert tone="info" title={t('reminders.template.isDefault')} /> : null}
              <FormField label={t('reminders.template.subject')} required>
                <Input value={subject} maxLength={REMINDER_SUBJECT_MAX} onChange={(e) => setSubject(e.target.value)} />
              </FormField>
              <FormField
                label={t('reminders.template.body')}
                required
                hint={t('reminders.template.placeholders', { list: template.data.placeholders.map((p) => `{{${p}}}`).join(', ') })}
              >
                <Textarea rows={8} value={body} maxLength={REMINDER_BODY_MAX} onChange={(e) => setBody(e.target.value)} />
              </FormField>
            </>
          ) : null}
          {error ? <Alert tone="danger" title={error} /> : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" disabled={busy || !template.data || template.data.isDefault} onClick={() => void run('reset')}>
            {t('reminders.template.reset')}
          </Button>
          <Button type="button" variant="secondary" disabled={busy} onClick={() => onOpenChange(false)}>
            {t('reminders.template.cancel')}
          </Button>
          <Button type="button" disabled={busy || !valid || !template.data} onClick={() => void run('save')}>
            {t('reminders.template.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
