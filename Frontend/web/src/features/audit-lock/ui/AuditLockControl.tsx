import type { AuditLockItem } from '@books/shared';
import { Lock } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { PasswordDialog } from './PasswordDialog.js';
import { SetPasswordDialog } from './SetPasswordDialog.js';
import { LedgerCombobox, type LedgerOption } from '../../../entities/ledger/index.js';
import { addAuditLock, getAuditLock, releaseAuditLock, removeAuditPassword } from '../../../shared/api/auditLock.js';
import { useInvalidateAccounting } from '../../../shared/hooks/useInvalidateAccounting.js';
import { useModuleMutation, useModuleQuery } from '../../../shared/hooks/useModuleData.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { translateApiError, useAccountingTranslation } from '../../../shared/i18n/index.js';
import { formatDate, isIsoDate, todayIso } from '../../../shared/lib/dates.js';
import { ApiErrorState, Button, CardSkeleton, ConfirmDialog, FormField, Input, SegmentedControl, toast } from '../../../shared/ui/index.js';

type Kind = 'date' | 'ledger';
const EMPTY = { kind: 'date' as Kind, throughDate: '', ledger: null as LedgerOption | null, note: '' };

/** The auditor's lock (T-6506): its password, what is closed now, and closing or opening it. */
export function AuditLockControl() {
  const { t } = useAccountingTranslation();
  const canSet = usePermission('accounting.approve');
  const query = useModuleQuery(['accounting', 'audit-lock'], getAuditLock);
  const invalidate = useInvalidateAccounting();
  const [dialog, setDialog] = useState<'password' | 'lock' | 'reset' | AuditLockItem | null>(null);
  const [form, setForm] = useState(EMPTY);
  const add = useModuleMutation(addAuditLock);
  const release = useModuleMutation((input: { id: string; password: string }) => releaseAuditLock(input.id, input.password));
  const reset = useModuleMutation(removeAuditPassword);

  if (query.error) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('accounting:auditLock.title')} />;
  if (!query.data) return <CardSkeleton className="h-20" />;
  const { password, locks, canReset } = query.data;
  const opening = dialog !== null && typeof dialog === 'object' ? dialog : null;
  const close = () => setDialog(null);
  const label = (l: AuditLockItem) =>
    l.kind === 'voucher'
      ? t('accounting:auditLock.item.voucher', { number: l.voucher?.number ?? '', date: formatDate(l.voucher?.date ?? '') })
      : t(`accounting:auditLock.item.${l.kind}`, { ledger: l.ledger?.name ?? '', date: formatDate(l.throughDate ?? '') });

  async function lock(typed: string) {
    const common = { throughDate: form.throughDate, note: form.note.trim() || null, password: typed };
    await add.mutateAsync(form.kind === 'ledger' && form.ledger ? { kind: 'ledger', ledgerId: form.ledger.id, ...common } : { kind: 'date', ...common });
    void invalidate();
    toast({ tone: 'success', title: t('accounting:auditLock.locked') });
  }
  async function unlock(typed: string) {
    await release.mutateAsync({ id: opening!.id, password: typed });
    void invalidate();
    toast({ tone: 'success', title: t('accounting:auditLock.opened') });
  }
  async function forget() {
    try {
      await reset.mutateAsync(undefined);
      toast({ tone: 'success', title: t('accounting:auditLock.resetDone') });
    } catch (e) {
      toast({ tone: 'danger', title: translateApiError(e) });
    }
    close();
  }

  return (
    <div className="flex flex-col gap-3">
      {locks.length === 0 ? <p className="text-sm text-text-muted">{t('accounting:auditLock.none')}</p> : null}
      {locks.length > 0 ? (
        <ul className="flex flex-col divide-y divide-border rounded-md border border-border" aria-label={t('accounting:auditLock.listLabel')}>
          {locks.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <span className="flex min-w-0 items-start gap-2 text-sm text-text">
                <Lock aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                <span className="min-w-0">
                  {l.voucher ? (
                    <Link to={`/accounting/vouchers/${l.voucher.id}`} className="font-medium text-primary underline underline-offset-2">
                      {label(l)}
                    </Link>
                  ) : (
                    <span className="font-medium">{label(l)}</span>
                  )}
                  <span className="block text-xs text-text-muted">
                    {t('accounting:auditLock.by', { who: l.lockedBy?.name ?? '', when: formatDate(l.lockedAt) })}
                    {l.note ? ` · ${l.note}` : ''}
                  </span>
                </span>
              </span>
              <Button type="button" size="sm" variant="outline" aria-label={t('accounting:auditLock.openOne', { what: label(l) })} onClick={() => setDialog(l)}>
                {t('accounting:auditLock.open')}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {password ? (
        <p className="text-sm text-text-muted">{t('accounting:auditLock.passwordBy', { who: password.setBy?.name ?? '', when: formatDate(password.setAt) })}</p>
      ) : (
        <p className="text-sm text-text-muted">{canSet ? t('accounting:auditLock.noPassword') : t('accounting:auditLock.askPassword')}</p>
      )}
      <div className="flex flex-wrap gap-2">
        {password ? (
          <Button
            type="button"
            onClick={() => {
              setForm(EMPTY);
              setDialog('lock');
            }}
          >
            {t('accounting:auditLock.lock')}
          </Button>
        ) : null}
        {password || canSet ? (
          <Button type="button" variant="outline" onClick={() => setDialog('password')}>
            {password ? t('accounting:auditLock.changePassword') : t('accounting:auditLock.setPassword')}
          </Button>
        ) : null}
        {password && canReset ? (
          <Button type="button" variant="outline" onClick={() => setDialog('reset')}>
            {t('accounting:auditLock.reset')}
          </Button>
        ) : null}
      </div>

      <SetPasswordDialog open={dialog === 'password'} onClose={close} exists={password !== null} />
      <PasswordDialog
        open={dialog === 'lock'}
        onClose={close}
        title={t('accounting:auditLock.lock')}
        description={t('accounting:auditLock.lockBody')}
        confirmLabel={t('accounting:auditLock.lockConfirm')}
        ready={isIsoDate(form.throughDate) && form.throughDate <= todayIso() && (form.kind === 'date' || form.ledger !== null)}
        onSubmit={lock}
      >
        <SegmentedControl
          aria-label={t('accounting:auditLock.what')}
          options={[
            { value: 'date', label: t('accounting:auditLock.kind.date') },
            { value: 'ledger', label: t('accounting:auditLock.kind.ledger') },
          ]}
          value={form.kind}
          onValueChange={(v) => setForm({ ...form, kind: v as Kind })}
        />
        {form.kind === 'ledger' ? (
          <FormField label={t('accounting:auditLock.ledger')} required>
            <LedgerCombobox value={form.ledger} onChange={(ledger) => setForm({ ...form, ledger })} />
          </FormField>
        ) : null}
        <FormField label={t('accounting:auditLock.throughDate')} required>
          <Input type="date" max={todayIso()} value={form.throughDate} onChange={(e) => setForm({ ...form, throughDate: e.target.value })} className="w-48" />
        </FormField>
        <FormField label={t('accounting:auditLock.note')}>
          <Input value={form.note} maxLength={300} onChange={(e) => setForm({ ...form, note: e.target.value })} />
        </FormField>
      </PasswordDialog>
      <PasswordDialog
        open={opening !== null}
        onClose={close}
        title={t('accounting:auditLock.openTitle')}
        description={opening ? t('accounting:auditLock.openBody', { what: label(opening) }) : ''}
        confirmLabel={t('accounting:auditLock.open')}
        onSubmit={unlock}
      />
      <ConfirmDialog
        open={dialog === 'reset'}
        onOpenChange={(next) => !next && close()}
        title={t('accounting:auditLock.reset')}
        description={t('accounting:auditLock.resetBody')}
        confirmLabel={t('accounting:auditLock.reset')}
        cancelLabel={t('common:actions.cancel')}
        onConfirm={() => void forget()}
      />
    </div>
  );
}
