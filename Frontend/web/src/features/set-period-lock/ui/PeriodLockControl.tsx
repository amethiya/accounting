import type { AccountingSettingsView } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { Lock } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

import { setPeriodLock } from '../../../shared/api/accounting.js';
import { ApiError } from '../../../shared/api/client.js';
import { useInvalidateAccounting } from '../../../shared/hooks/useInvalidateAccounting.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { translateApiError, useAccountingTranslation } from '../../../shared/i18n/index.js';
import { formatDate, isIsoDate, todayIso } from '../../../shared/lib/dates.js';
import {
  Alert,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  SegmentedControl,
  StatusChip,
  toast,
} from '../../../shared/ui/index.js';

type Mode = 'lock' | 'unlock';

/**
 * The period lock (T-0806 D5, Q-ACC-02 A). Shows the current lock; an approver can move it
 * after a confirmation that says what the new lock does. The request carries the lock it was
 * based on (`expectedLockedThrough`), so a change made by someone else meanwhile is refused
 * with `ACCOUNTING_LOCK_CHANGED` and the dialog offers a reload instead of overwriting it.
 */
export function PeriodLockControl({ settings }: { settings: AccountingSettingsView }) {
  const { t } = useAccountingTranslation();
  const canApprove = usePermission('accounting.approve');
  const invalidate = useInvalidateAccounting();
  const dateId = useId();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>('lock');
  const [date, setDate] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const mutation = useMutation({
    mutationFn: (lockedThrough: string | null) =>
      setPeriodLock({ lockedThrough, expectedLockedThrough: settings.lockedThrough }),
  });

  const current = settings.lockedThrough;
  // Reset only when the dialog opens: a refetch after a conflict must not wipe the conflict message.
  const lockAtOpen = useRef(current);
  lockAtOpen.current = current;
  useEffect(() => {
    if (!open) return;
    setMode('lock');
    setDate(lockAtOpen.current ?? '');
    setError(null);
    setConflict(false);
  }, [open]);

  const next = mode === 'unlock' ? null : date;
  const valid = mode === 'unlock' ? current !== null : isIsoDate(date) && date !== current && date <= todayIso();

  function effectText(): string {
    if (mode === 'lock') return t('accounting:settings.lock.effect.lock', { date: isIsoDate(date) ? formatDate(date) : '…' });
    return current ? t('accounting:settings.lock.effect.unlock', { date: formatDate(current) }) : '';
  }

  async function confirm() {
    setError(null);
    try {
      await mutation.mutateAsync(next);
      toast({ tone: 'success', title: t('accounting:settings.lock.saved') });
      setOpen(false);
    } catch (e) {
      if (e instanceof ApiError && e.reason === 'ACCOUNTING_LOCK_CHANGED') {
        // Say what the lock is now (the generic errors: wording has no date), and offer the reload.
        const now = typeof e.params?.current === 'string' && isIsoDate(e.params.current) ? e.params.current : null;
        setConflict(true);
        setError(now ? t('accounting:settings.lock.conflict', { date: formatDate(now) }) : t('accounting:settings.lock.conflictNone'));
      } else {
        setError(translateApiError(e));
      }
    } finally {
      void invalidate();
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2" data-testid="lock-state">
        <span className="text-sm text-text-muted">{t('accounting:settings.lock.current')}</span>
        {current ? (
          <StatusChip tone="warning" size="md" className="tabular-nums">
            <Lock aria-hidden="true" className="h-3.5 w-3.5" />
            {t('accounting:settings.lock.through', { date: formatDate(current) })}
          </StatusChip>
        ) : (
          <StatusChip tone="neutral" size="md">
            {t('accounting:settings.lock.none')}
          </StatusChip>
        )}
      </div>
      <p className="text-sm text-text-muted">{t('accounting:settings.lock.hint')}</p>
      {canApprove ? (
        <Button type="button" variant="outline" className="self-start" onClick={() => setOpen(true)}>
          {t('accounting:settings.lock.change')}
        </Button>
      ) : (
        <p className="text-sm text-text-muted">{t('accounting:settings.lock.readOnly')}</p>
      )}

      <Dialog open={open} onOpenChange={(v) => !mutation.isPending && setOpen(v)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('accounting:settings.lock.dialog.title')}</DialogTitle>
            <DialogDescription>{t('accounting:settings.lock.dialog.body')}</DialogDescription>
          </DialogHeader>
          {error ? (
            <Alert
              tone="danger"
              title={error}
              description={
                conflict ? (
                  <Button type="button" size="sm" variant="outline" onClick={() => setOpen(false)}>
                    {t('accounting:settings.lock.reload')}
                  </Button>
                ) : undefined
              }
            />
          ) : null}
          <SegmentedControl
            aria-label={t('accounting:settings.lock.dialog.mode')}
            options={[
              { value: 'lock', label: t('accounting:settings.lock.mode.lock') },
              ...(current ? [{ value: 'unlock', label: t('accounting:settings.lock.mode.unlock') }] : []),
            ]}
            value={mode}
            onValueChange={(v) => setMode(v as Mode)}
          />
          {mode === 'lock' ? (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={dateId}>{t('accounting:settings.lock.dialog.date')}</Label>
              <Input id={dateId} type="date" value={date} max={todayIso()} onChange={(e) => setDate(e.target.value)} className="w-48" />
            </div>
          ) : null}
          {valid ? <p className="text-sm text-text" role="status">{effectText()}</p> : null}
          <DialogFooter>
            <Button type="button" variant="secondary" disabled={mutation.isPending} onClick={() => setOpen(false)}>
              {t('common:actions.cancel')}
            </Button>
            <Button type="button" loading={mutation.isPending} disabled={!valid || conflict} onClick={() => void confirm()}>
              {mode === 'unlock' ? t('accounting:settings.lock.confirm.unlock') : t('accounting:settings.lock.confirm.lock')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
