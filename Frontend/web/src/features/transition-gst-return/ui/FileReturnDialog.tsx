import { GST_ARN_RE, periodRange } from '@books/shared';
import { useEffect, useState } from 'react';

import { ApiError } from '../../../shared/api/client.js';
import { translateApiError, useGstTranslation } from '../../../shared/i18n/index.js';
import { formatDate, todayIso } from '../../../shared/lib/dates.js';
import { Alert, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, Input, Textarea } from '../../../shared/ui/index.js';

export interface FileReturnDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnType: 'gstr1' | 'gstr3b';
  period: string;
  onSubmit: (input: { filedOn: string; arn: string | undefined; note: string | undefined }) => Promise<void>;
  onReload: () => void;
}

const NOTE_MAX = 500;

/**
 * "Mark as filed" (T-1914 D4, Q-GST-17 A): the user records that the return was filed on the GST portal, with the date and the ARN.
 * This does not file anything. The date cannot be before the period starts or after today.
 */
export function FileReturnDialog({ open, onOpenChange, returnType, period, onSubmit, onReload }: FileReturnDialogProps) {
  const { t } = useGstTranslation();
  const today = todayIso();
  const min = periodRange(period).from;
  const [filedOn, setFiledOn] = useState(today);
  const [arn, setArn] = useState('');
  const [note, setNote] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);

  useEffect(() => {
    if (open) {
      setFiledOn(today);
      setArn('');
      setNote('');
      setTouched(false);
      setError(null);
      setConflict(false);
    }
  }, [open, today]);

  const dateError = !filedOn
    ? t('gst:returnStatus.file.dateRequired')
    : filedOn < min
      ? t('gst:returnStatus.file.dateTooEarly', { date: formatDate(min) })
      : filedOn > today
        ? t('gst:returnStatus.file.dateFuture')
        : undefined;
  const arnError = arn !== '' && !GST_ARN_RE.test(arn) ? t('gst:returnStatus.file.arnInvalid') : undefined;

  async function submit() {
    setTouched(true);
    if (dateError || arnError) return;
    setBusy(true);
    setError(null);
    setConflict(false);
    try {
      await onSubmit({ filedOn, arn: arn === '' ? undefined : arn, note: note.trim() === '' ? undefined : note.trim() });
      onOpenChange(false);
    } catch (e) {
      setError(translateApiError(e));
      setConflict(e instanceof ApiError && e.reason === 'GST_RETURN_VERSION_CONFLICT');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('gst:returnStatus.file.title', { type: returnType === 'gstr1' ? 'GSTR-1' : 'GSTR-3B' })}</DialogTitle>
          <DialogDescription>{t('gst:returnStatus.file.description')}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <FormField label={t('gst:returnStatus.file.filedOn')} required {...(touched && dateError ? { error: dateError } : {})}>
            <Input type="date" value={filedOn} min={min} max={today} onChange={(e) => setFiledOn(e.target.value)} disabled={busy} />
          </FormField>
          <FormField label={t('gst:returnStatus.file.arn')} hint={t('gst:returnStatus.file.arnHint')} {...(touched && arnError ? { error: arnError } : {})}>
            <Input
              value={arn}
              maxLength={15}
              autoComplete="off"
              spellCheck={false}
              className="font-mono uppercase tabular-nums"
              onChange={(e) => setArn(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
              disabled={busy}
            />
          </FormField>
          <FormField label={t('gst:returnStatus.file.note')}>
            <Textarea value={note} maxLength={NOTE_MAX} rows={3} onChange={(e) => setNote(e.target.value)} disabled={busy} />
          </FormField>
          {error ? (
            <Alert
              tone="danger"
              title={error}
              description={
                conflict ? (
                  <Button size="sm" variant="outline" onClick={onReload}>
                    {t('gst:returnStatus.reload')}
                  </Button>
                ) : undefined
              }
            />
          ) : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)} disabled={busy}>
            {t('common:actions.cancel')}
          </Button>
          <Button type="button" loading={busy} onClick={() => void submit()}>
            {t('gst:returnStatus.file.confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
