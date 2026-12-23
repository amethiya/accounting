import { passwordPolicy } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import type { FormEvent } from 'react';

import { changePassword } from '../../../shared/api/auth.js';
import { translateApiError, useAppTranslation } from '../../../shared/i18n/index.js';
import { useSessionStore } from '../../../shared/model/session.store.js';
import {
  Alert,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Input,
} from '../../../shared/ui/index.js';

const MIN_LENGTH = 10;
const FORM_ID = 'change-password-form';

type Errors = Partial<Record<'current' | 'next' | 'again', string>>;

/**
 * "Change password" in the user menu. The server signs every device out when the password changes, this one too, so
 * saving ends on the sign-in page with a line that says why.
 */
export function ChangePasswordDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t } = useAppTranslation('auth');
  const [values, setValues] = useState({ current: '', next: '', again: '' });
  const [errors, setErrors] = useState<Errors>({});
  const save = useMutation({
    mutationFn: () => changePassword({ currentPassword: values.current, newPassword: values.next }),
    onSuccess: () => useSessionStore.getState().signOut('passwordChanged'),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const found: Errors = {
      ...(values.current === '' ? { current: t('validation.passwordRequired') } : {}),
      ...(!passwordPolicy.safeParse(values.next).success ? { next: t('changePassword.short', { min: MIN_LENGTH }) } : {}),
      ...(values.next !== values.again ? { again: t('changePassword.different') } : {}),
    };
    setErrors(found);
    if (Object.keys(found).length === 0) save.mutate();
  }

  const fields: Array<{ name: keyof Errors; label: string; autoComplete: string; hint?: string }> = [
    { name: 'current', label: t('changePassword.current'), autoComplete: 'current-password' },
    { name: 'next', label: t('changePassword.next'), autoComplete: 'new-password', hint: t('changePassword.hint', { min: MIN_LENGTH }) },
    { name: 'again', label: t('changePassword.again'), autoComplete: 'new-password' },
  ];

  return (
    <Dialog open={open} onOpenChange={(next) => !save.isPending && onOpenChange(next)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('changePassword.title')}</DialogTitle>
          <DialogDescription>{t('changePassword.body')}</DialogDescription>
        </DialogHeader>
        <form id={FORM_ID} className="flex flex-col gap-4" noValidate onSubmit={submit}>
          {save.error ? <Alert tone="danger" title={translateApiError(save.error)} /> : null}
          {fields.map(({ name, label, autoComplete, hint }) => (
            <FormField key={name} label={label} required {...(hint ? { hint } : {})} {...(errors[name] ? { error: errors[name] } : {})}>
              <Input type="password" autoComplete={autoComplete} value={values[name]} onChange={(e) => setValues((v) => ({ ...v, [name]: e.target.value }))} />
            </FormField>
          ))}
        </form>
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)} disabled={save.isPending}>
            {t('changePassword.cancel')}
          </Button>
          <Button type="submit" form={FORM_ID} loading={save.isPending}>
            {t('changePassword.submit')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
