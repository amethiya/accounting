import { AUDIT_PASSWORD_MIN } from '@books/shared';
import { useEffect, useState, type FormEvent } from 'react';

import { setAuditPassword } from '../../../shared/api/auditLock.js';
import { useModuleMutation } from '../../../shared/hooks/useModuleData.js';
import { translateApiError, useAccountingTranslation } from '../../../shared/i18n/index.js';
import { Alert, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, Input, toast } from '../../../shared/ui/index.js';

const FIELDS = ['current', 'next', 'again'] as const;

/** The first audit password, or a new one in place of the old. Typed twice, because nobody in the company can look it up. */
export function SetPasswordDialog({ open, onClose, exists }: { open: boolean; onClose: () => void; exists: boolean }) {
  const { t } = useAccountingTranslation();
  const [form, setForm] = useState({ current: '', next: '', again: '' });
  const [error, setError] = useState<string | null>(null);
  const save = useModuleMutation(setAuditPassword);
  useEffect(() => {
    setForm({ current: '', next: '', again: '' });
    setError(null);
  }, [open]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (form.next.length < AUDIT_PASSWORD_MIN) return setError(t('accounting:auditLock.tooShort', { min: AUDIT_PASSWORD_MIN }));
    if (form.next !== form.again) return setError(t('accounting:auditLock.notSame'));
    try {
      await save.mutateAsync({ next: form.next, ...(exists ? { current: form.current } : {}) });
      toast({ tone: 'success', title: t('accounting:auditLock.passwordSaved') });
      onClose();
    } catch (e) {
      setError(translateApiError(e));
    }
  }
  return (
    <Dialog open={open} onOpenChange={(next) => !next && !save.isPending && onClose()}>
      <DialogContent>
        <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{exists ? t('accounting:auditLock.changePassword') : t('accounting:auditLock.setPassword')}</DialogTitle>
            <DialogDescription>{t('accounting:auditLock.setBody')}</DialogDescription>
          </DialogHeader>
          {error ? <Alert tone="danger" title={error} /> : null}
          {FIELDS.filter((name) => exists || name !== 'current').map((name) => (
            <FormField key={name} label={t(`accounting:auditLock.${name}`)} required>
              <Input type="password" autoComplete="new-password" value={form[name]} onChange={(e) => setForm({ ...form, [name]: e.target.value })} />
            </FormField>
          ))}
          <DialogFooter>
            <Button type="button" variant="secondary" disabled={save.isPending} onClick={onClose}>
              {t('common:actions.cancel')}
            </Button>
            <Button type="submit" loading={save.isPending} disabled={!form.next || !form.again || (exists && !form.current)}>
              {t('accounting:auditLock.savePassword')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
