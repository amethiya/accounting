import { GST_ARN_RE, periodRange } from '@books/shared';
import { useState } from 'react';

import { ApiError } from '../../../shared/api/client.js';
import { useGstTranslation } from '../../../shared/i18n/index.js';
import { formatDate, todayIso } from '../../../shared/lib/dates.js';
import { Button, FormDialog } from '../../../shared/ui/index.js';

export interface FileReturnDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnType: 'gstr1' | 'gstr3b';
  period: string;
  onSubmit: (input: { filedOn: string; arn: string | undefined; note: string | undefined }) => Promise<void>;
  onReload: () => void;
}

/**
 * "Mark as filed" (T-1914 D4, Q-GST-17 A): the user records that the return was filed on the GST portal, with the date and the ARN.
 * This does not file anything. The date cannot be before the period starts or after today.
 */
export function FileReturnDialog({ open, onOpenChange, returnType, period, onSubmit, onReload }: FileReturnDialogProps) {
  const { t } = useGstTranslation();
  const today = todayIso();
  const min = periodRange(period).from;
  const [conflict, setConflict] = useState(false);
  const close = () => {
    setConflict(false);
    onOpenChange(false);
  };

  return (
    <FormDialog
      open={open}
      onClose={close}
      title={t('gst:returnStatus.file.title', { type: returnType === 'gstr1' ? 'GSTR-1' : 'GSTR-3B' })}
      description={t('gst:returnStatus.file.description')}
      submitLabel={t('gst:returnStatus.file.confirm')}
      initialValues={{ filedOn: today, arn: '', note: '' }}
      onSubmit={async (_, { values }) => {
        setConflict(false);
        try {
          await onSubmit({ filedOn: values.filedOn, arn: values.arn || undefined, note: values.note.trim() || undefined });
        } catch (error) {
          setConflict(error instanceof ApiError && error.reason === 'GST_RETURN_VERSION_CONFLICT');
          throw error;
        }
        close();
      }}
      notice={
        conflict ? (
          <Button type="button" size="sm" variant="outline" className="self-start" onClick={onReload}>
            {t('gst:returnStatus.reload')}
          </Button>
        ) : null
      }
      fields={[
        {
          name: 'filedOn',
          type: 'date',
          label: t('gst:returnStatus.file.filedOn'),
          required: t('gst:returnStatus.file.dateRequired'),
          validation: {
            min,
            max: today,
            message: ({ filedOn }) => (filedOn < min ? t('gst:returnStatus.file.dateTooEarly', { date: formatDate(min) }) : t('gst:returnStatus.file.dateFuture')),
          },
        },
        {
          name: 'arn',
          type: 'text',
          label: t('gst:returnStatus.file.arn'),
          hint: t('gst:returnStatus.file.arnHint'),
          uppercase: true,
          autoComplete: 'off',
          validation: { maxLength: 15, pattern: GST_ARN_RE, message: t('gst:returnStatus.file.arnInvalid') },
        },
        { name: 'note', type: 'textarea', label: t('gst:returnStatus.file.note'), validation: { maxLength: 500 } },
      ]}
    />
  );
}
