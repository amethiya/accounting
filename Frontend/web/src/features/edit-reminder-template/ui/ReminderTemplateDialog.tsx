import { REMINDER_BODY_MAX, REMINDER_SUBJECT_MAX } from '@books/shared';
import type { LocaleCode } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { useInvalidatePaymentTracking, useReminderTemplate } from '../../../entities/payment-tracking/index.js';
import { putReminderTemplate, resetReminderTemplate } from '../../../shared/api/paymentTracking.js';
import { translateApiError, useAppTranslation } from '../../../shared/i18n/index.js';
import {
  Alert,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Form,
  SegmentedControl,
  Skeleton,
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
  const save = useMutation({ mutationFn: (words: { subject: string; body: string }) => putReminderTemplate({ locale, ...words }) });
  const reset = useMutation({ mutationFn: () => resetReminderTemplate(locale) });
  const busy = save.isPending || reset.isPending;

  async function refresh(message: string) {
    toast({ tone: 'success', title: message });
    await invalidate();
    await template.refetch();
  }

  async function restoreStandardWords() {
    try {
      await reset.mutateAsync();
    } catch (e) {
      toast({ tone: 'danger', title: translateApiError(e) });
      return;
    }
    await refresh(t('reminders.template.resetDone'));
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
            <Form
              // Another language, or newly saved words, start the form afresh.
              key={`${locale}:${template.data.subject}:${template.data.body}`}
              columns={1}
              initialValues={{ subject: template.data.subject, body: template.data.body }}
              onSubmit={async (_, { values }) => {
                await save.mutateAsync({ subject: values.subject.trim(), body: values.body.trim() });
                await refresh(t('reminders.template.saved'));
              }}
              notice={template.data.isDefault ? <Alert tone="info" title={t('reminders.template.isDefault')} /> : null}
              fields={[
                { name: 'subject', type: 'text', label: t('reminders.template.subject'), required: true, validation: { maxLength: REMINDER_SUBJECT_MAX } },
                {
                  name: 'body',
                  type: 'textarea',
                  rows: 8,
                  label: t('reminders.template.body'),
                  hint: t('reminders.template.placeholders', { list: template.data.placeholders.map((p) => `{{${p}}}`).join(', ') }),
                  required: true,
                  validation: { maxLength: REMINDER_BODY_MAX },
                },
              ]}
              actions={() => (
                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <Button type="button" variant="ghost" disabled={busy || template.data.isDefault} onClick={() => void restoreStandardWords()}>
                    {t('reminders.template.reset')}
                  </Button>
                  <Button type="button" variant="secondary" disabled={busy} onClick={() => onOpenChange(false)}>
                    {t('reminders.template.cancel')}
                  </Button>
                  <Button type="submit" disabled={busy}>
                    {t('reminders.template.save')}
                  </Button>
                </div>
              )}
            />
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
