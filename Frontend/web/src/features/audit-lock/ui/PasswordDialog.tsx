import { useEffect, useState, type FormEvent, type ReactNode } from 'react';

import { translateApiError, useAccountingTranslation } from '../../../shared/i18n/index.js';
import { Alert, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, Input } from '../../../shared/ui/index.js';

export interface PasswordDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description: string;
  confirmLabel: string;
  /** What else the action needs; asked before the password. */
  children?: ReactNode;
  ready?: boolean;
  onSubmit: (password: string) => Promise<unknown>;
}

/** Every audit action ends with the audit password (T-6506). It is never kept after the dialog closes. */
export function PasswordDialog({ open, onClose, title, description, confirmLabel, children, ready = true, onSubmit }: PasswordDialogProps) {
  const { t } = useAccountingTranslation();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setPassword('');
    setError(null);
  }, [open]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSubmit(password);
      onClose();
    } catch (e) {
      setError(translateApiError(e));
      setPassword('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !busy && onClose()}>
      <DialogContent>
        <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          {error ? <Alert tone="danger" title={error} /> : null}
          {children}
          <FormField label={t('accounting:auditLock.passwordField')} required>
            <Input type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />
          </FormField>
          <DialogFooter>
            <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>
              {t('common:actions.cancel')}
            </Button>
            <Button type="submit" loading={busy} disabled={!ready || password === ''}>
              {confirmLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
