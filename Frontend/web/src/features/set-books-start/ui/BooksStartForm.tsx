import type { AccountingSettingsView } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useId, useState } from 'react';

import { setBooksStartDate } from '../../../shared/api/accounting.js';
import { useInvalidateAccounting } from '../../../shared/hooks/useInvalidateAccounting.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { translateApiError, useAccountingTranslation } from '../../../shared/i18n/index.js';
import { formatDate, isIsoDate } from '../../../shared/lib/dates.js';
import { Alert, Button, Input, Label, toast } from '../../../shared/ui/index.js';

/**
 * The books start date (T-0806 D5): editable only by an approver and only while nothing has
 * been posted; afterwards it reads as plain text with the reason it is fixed.
 */
export function BooksStartForm({ settings }: { settings: AccountingSettingsView }) {
  const { t } = useAccountingTranslation();
  const canApprove = usePermission('accounting.approve');
  const invalidate = useInvalidateAccounting();
  const fieldId = useId();
  const [value, setValue] = useState(settings.booksStartDate);
  const [error, setError] = useState<string | null>(null);
  const mutation = useMutation({ mutationFn: (booksStartDate: string) => setBooksStartDate({ booksStartDate }) });

  useEffect(() => setValue(settings.booksStartDate), [settings.booksStartDate]);

  const editable = canApprove && !settings.hasPostedVouchers;
  const changed = isIsoDate(value) && value !== settings.booksStartDate;

  async function save() {
    setError(null);
    try {
      await mutation.mutateAsync(value);
      toast({ tone: 'success', title: t('accounting:settings.booksStart.saved') });
    } catch (e) {
      setError(translateApiError(e));
    } finally {
      void invalidate();
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {error ? <Alert tone="danger" title={error} /> : null}
      {editable ? (
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor={fieldId}>{t('accounting:settings.booksStart.label')}</Label>
            <Input id={fieldId} type="date" value={value} className="w-44" onChange={(e) => setValue(e.target.value)} />
          </div>
          <Button type="button" disabled={!changed} loading={mutation.isPending} onClick={() => void save()}>
            {t('common:actions.save')}
          </Button>
        </div>
      ) : (
        <p className="text-sm">
          <span className="text-text-muted">{t('accounting:settings.booksStart.label')}: </span>
          <span className="font-medium tabular-nums">{formatDate(settings.booksStartDate)}</span>
        </p>
      )}
      <p className="text-sm text-text-muted">
        {settings.hasPostedVouchers ? t('accounting:settings.booksStart.fixed') : t('accounting:settings.booksStart.hint')}
      </p>
    </div>
  );
}
