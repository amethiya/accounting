import type { LookupInvitationResponse } from '@books/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { RateLimitedNotice } from './RateLimitedNotice.js';
import type { AuthSuccess } from '../../../shared/api/auth.js';
import { ApiError } from '../../../shared/api/client.js';
import { acceptInvitation } from '../../../shared/api/users.js';
import { encodeFieldIssue, translateApiError, useAppTranslation, useFieldErrorText } from '../../../shared/i18n/index.js';
import { withDefined } from '../../../shared/lib/optional-props.js';
import { Alert, Button, FormField, Input } from '../../../shared/ui/index.js';
import { MfaCodeField } from '../../login/MfaCodeField.js';
import { rateLimitSeconds } from '../model/rateLimit.js';

export interface AcceptInvitationFormProps {
  /** Held in memory only: it came from the URL fragment and is never stored. */
  token: string;
  invitation: LookupInvitationResponse;
  onAccepted: (result: AuthSuccess) => void;
}

const tooShort = encodeFieldIssue({ code: 'TOO_SHORT', params: { min: 10 } });
const tooLong = encodeFieldIssue({ code: 'TOO_LONG', params: { max: 200 } });
const required = encodeFieldIssue({ code: 'REQUIRED' });

const newAccountSchema = z.object({
  fullName: z.string().trim().min(1, required).max(120, encodeFieldIssue({ code: 'TOO_LONG', params: { max: 120 } })),
  password: z.string().min(10, tooShort).max(200, tooLong),
  confirm: z.string(),
  mfaCode: z.string().optional(),
});
const existingSchema = z.object({
  fullName: z.string().optional(),
  password: z.string().min(1, required),
  confirm: z.string().optional(),
  mfaCode: z.string().optional(),
});
type Values = z.infer<typeof newAccountSchema>;

/**
 * The accept form (T-0705 D5). A new account sets a name and a password; an existing account
 * confirms the password it already has (and its authentication code when MFA is on). For an
 * existing account the invitation's `fullName` is what the inviter typed, not the account's own
 * name, so it is neither shown nor sent.
 */
export function AcceptInvitationForm({ token, invitation, onAccepted }: AcceptInvitationFormProps) {
  const { t } = useAppTranslation(['auth', 'validation', 'errors']);
  const fieldError = useFieldErrorText();
  const [error, setError] = useState<unknown>(null);
  const [mismatch, setMismatch] = useState(false);
  const [busy, setBusy] = useState(false);
  const isNew = !invitation.accountExists;

  const form = useForm<Values>({
    resolver: zodResolver(isNew ? newAccountSchema : existingSchema),
    defaultValues: { fullName: isNew ? invitation.fullName : '', password: '', confirm: '', mfaCode: '' },
  });
  const errors = form.formState.errors;

  async function submit(values: Values) {
    setError(null);
    if (isNew && values.password !== values.confirm) {
      setMismatch(true);
      return;
    }
    setMismatch(false);
    setBusy(true);
    try {
      const result = await acceptInvitation({
        token,
        password: values.password,
        ...(isNew ? { fullName: values.fullName.trim() } : {}),
        ...(!isNew && invitation.mfaRequired && values.mfaCode ? { mfaCode: values.mfaCode.trim() } : {}),
      });
      onAccepted(result);
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  }

  const limited = error instanceof ApiError ? rateLimitSeconds(error) : null;

  return (
    <form className="flex flex-col gap-4" noValidate onSubmit={form.handleSubmit((values) => void submit(values))}>
      {limited !== null ? (
        <RateLimitedNotice seconds={limited} />
      ) : error ? (
        <Alert tone="danger" title={translateApiError(error)} />
      ) : null}

      {isNew ? (
        <FormField label={t('auth:invite.field.fullName')} required {...withDefined('error', fieldError(errors.fullName?.message))}>
          <Input autoComplete="name" {...form.register('fullName')} />
        </FormField>
      ) : null}

      <FormField
        label={isNew ? t('auth:invite.field.newPassword') : t('auth:invite.field.currentPassword')}
        required
        {...(isNew ? { hint: t('auth:invite.field.passwordHint') } : {})}
        {...withDefined('error', fieldError(errors.password?.message))}
      >
        <Input type="password" autoComplete={isNew ? 'new-password' : 'current-password'} {...form.register('password')} />
      </FormField>

      {isNew ? (
        <FormField
          label={t('auth:invite.field.confirmPassword')}
          required
          {...withDefined('error', mismatch ? t('auth:invite.passwordMismatch') : undefined)}
        >
          <Input type="password" autoComplete="new-password" {...form.register('confirm')} />
        </FormField>
      ) : null}

      {!isNew && invitation.mfaRequired ? <MfaCodeField {...form.register('mfaCode')} /> : null}

      <Button type="submit" loading={busy}>
        {isNew ? t('auth:invite.submit.new') : t('auth:invite.submit.existing')}
      </Button>
    </form>
  );
}
