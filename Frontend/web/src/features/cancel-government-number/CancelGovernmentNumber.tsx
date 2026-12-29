import { GOVERNMENT_CANCEL_REASONS } from '@books/shared';
import type { GovernmentCancelReason } from '@books/shared';
import { useState } from 'react';

import { useGstTranslation } from '../../shared/i18n/index.js';
import { FormField, ReasonDialog, Select, toast } from '../../shared/ui/index.js';

/** The longest reason the government site takes. */
const REASON_MAX = 100;

/** Asks why an e-invoice or an e-way bill is cancelled, in the government's four reasons and a few words. */
export function CancelGovernmentNumber({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  /** Without a number nothing is cancelled with the government, so only the words are asked. */
  askReason = true,
  onCancel,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  askReason?: boolean;
  onCancel: (why: { reasonCode: GovernmentCancelReason; reason: string }) => Promise<unknown>;
}) {
  const { t } = useGstTranslation();
  const [reasonCode, setReasonCode] = useState<GovernmentCancelReason>('mistake');
  return (
    <ReasonDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      reasonLabel={t(askReason ? 'gst:cancelNumber.words' : 'common:record.reason')}
      confirmLabel={confirmLabel}
      cancelLabel={t('gst:cancelNumber.keep')}
      maxLength={REASON_MAX}
      onSubmit={async (reason) => {
        await onCancel({ reasonCode: askReason ? reasonCode : 'other', reason });
        toast({ tone: 'success', title: t('common:record.saved') });
      }}
    >
      {askReason ? (
        <FormField label={t('common:record.reason')} required>
          <Select value={reasonCode} onValueChange={(v) => setReasonCode(v as GovernmentCancelReason)} options={GOVERNMENT_CANCEL_REASONS.map((r) => ({ value: r, label: t(`gst:cancelNumber.reason.${r}`) }))} />
        </FormField>
      ) : null}
    </ReasonDialog>
  );
}
