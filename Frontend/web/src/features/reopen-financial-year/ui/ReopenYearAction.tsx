import { YEAR_END_REASON_MAX, YEAR_END_REASON_MIN } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { LockOpen } from 'lucide-react';
import { useState } from 'react';

import { useInvalidateYearEnd } from '../../../entities/financial-year/index.js';
import { reopenFinancialYear } from '../../../shared/api/accounting.js';
import { useYearEndTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { Button, Can, ReasonDialog, toast } from '../../../shared/ui/index.js';

export interface ReopenYearActionProps {
  financialYear: { id: string; label: string };
  /** The journal that will be voided; `null` when the year had no profit or loss. */
  transferVoucherNumber: string | null;
  /** The lock that comes back; `null` for none, `undefined` when this screen does not know it. */
  lockBeforeClose?: string | null | undefined;
  size?: 'sm' | 'md';
  onReopened?: () => void;
}

/** "Reopen year" (`accounting.approve`): undoes the closing with a written reason (T-2011 D5). */
export function ReopenYearAction({ financialYear, transferVoucherNumber, lockBeforeClose, size = 'md', onReopened }: ReopenYearActionProps) {
  const { t } = useYearEndTranslation();
  const invalidate = useInvalidateYearEnd();
  const [open, setOpen] = useState(false);
  const mutation = useMutation({ mutationFn: (reason: string) => reopenFinancialYear(financialYear.id, reason) });

  async function submit(reason: string) {
    try {
      await mutation.mutateAsync(reason);
    } finally {
      void invalidate();
    }
    toast({ tone: 'success', title: t('yearEnd:reopen.success', { label: financialYear.label }) });
    onReopened?.();
  }

  return (
    <Can permission="accounting.approve">
      <Button type="button" variant="outline" size={size} onClick={() => setOpen(true)}>
        <LockOpen aria-hidden="true" className="h-4 w-4" />
        {t('yearEnd:reopen.action')}
      </Button>
      <ReasonDialog
        open={open}
        onOpenChange={setOpen}
        tone="danger"
        title={t('yearEnd:reopen.title', { label: financialYear.label })}
        description={t('yearEnd:reopen.body')}
        reasonLabel={t('yearEnd:reopen.reason')}
        minLength={YEAR_END_REASON_MIN}
        hint={(length) => t('yearEnd:reopen.hint', { min: YEAR_END_REASON_MIN, max: YEAR_END_REASON_MAX, length })}
        confirmLabel={t('yearEnd:reopen.action')}
        cancelLabel={t('common:actions.cancel')}
        onSubmit={submit}
      >
        <ul className="flex list-disc flex-col gap-1 rounded-md bg-danger-subtle py-3 pl-8 pr-4 text-sm text-text" aria-label={t('yearEnd:reopen.effects')}>
          {transferVoucherNumber ? <li>{t('yearEnd:reopen.effectJournal', { number: transferVoucherNumber })}</li> : null}
          <li>{t('yearEnd:reopen.effectOpen', { label: financialYear.label })}</li>
          {lockBeforeClose === undefined ? null : (
            <li>{lockBeforeClose === null ? t('yearEnd:reopen.effectNoLock') : t('yearEnd:reopen.effectLock', { date: formatDate(lockBeforeClose) })}</li>
          )}
        </ul>
      </ReasonDialog>
    </Can>
  );
}
