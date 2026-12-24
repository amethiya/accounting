import type { LookupInvitationResponse } from '@books/shared';
import { useState } from 'react';

import { RateLimitedNotice } from './RateLimitedNotice.js';
import type { AuthSuccess } from '../../../shared/api/auth.js';
import { ApiError } from '../../../shared/api/client.js';
import { acceptInvitation } from '../../../shared/api/users.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { Button, Form, asTyped } from '../../../shared/ui/index.js';
import { useMfaCodeField } from '../../login/useMfaCodeField.js';
import { rateLimitSeconds } from '../model/rateLimit.js';

export interface AcceptInvitationFormProps {
  /** Held in memory only: it came from the URL fragment and is never stored. */
  token: string;
  invitation: LookupInvitationResponse;
  onAccepted: (result: AuthSuccess) => void;
}

interface Values {
  fullName: string;
  password: string;
  confirm: string;
  mfaCode: string;
}

/**
 * The accept form (T-0705 D5). A new account sets a name and a password; an existing account
 * confirms the password it already has (and its authentication code when MFA is on). For an
 * existing account the invitation's `fullName` is what the inviter typed, not the account's own
 * name, so it is neither shown nor sent.
 */
export function AcceptInvitationForm({ token, invitation, onAccepted }: AcceptInvitationFormProps) {
  const { t } = useAppTranslation(['auth', 'validation', 'errors']);
  const mfaCodeField = useMfaCodeField();
  const [waitSeconds, setWaitSeconds] = useState<number | null>(null);
  const isNew = !invitation.accountExists;

  async function accept({ fullName, password, mfaCode }: Values) {
    setWaitSeconds(null);
    try {
      const result = await acceptInvitation({
        token,
        password,
        ...(isNew ? { fullName: fullName.trim() } : {}),
        ...(!isNew && invitation.mfaRequired && mfaCode ? { mfaCode: mfaCode.trim() } : {}),
      });
      onAccepted(result);
    } catch (error) {
      const seconds = error instanceof ApiError ? rateLimitSeconds(error) : null;
      // "Too many tries" has its own message with a countdown; the form shows everything else.
      if (seconds === null) throw error;
      setWaitSeconds(seconds);
    }
  }

  return (
    <Form
      columns={1}
      initialValues={{ fullName: isNew ? invitation.fullName : '', password: '', confirm: '', mfaCode: '' }}
      toBody={asTyped}
      onSubmit={accept}
      notice={waitSeconds === null ? null : <RateLimitedNotice seconds={waitSeconds} />}
      fields={[
        { name: 'fullName', type: 'text', label: t('auth:invite.field.fullName'), required: true, autoComplete: 'name', show: () => isNew, validation: { maxLength: 120 } },
        isNew
          ? {
              name: 'password',
              type: 'password',
              label: t('auth:invite.field.newPassword'),
              hint: t('auth:invite.field.passwordHint'),
              required: true,
              autoComplete: 'new-password',
              validation: { minLength: 10, maxLength: 200 },
            }
          : { name: 'password', type: 'password', label: t('auth:invite.field.currentPassword'), required: true, autoComplete: 'current-password' },
        {
          name: 'confirm',
          type: 'password',
          label: t('auth:invite.field.confirmPassword'),
          required: true,
          autoComplete: 'new-password',
          show: () => isNew,
          validation: { custom: (value, values) => (value === values.password ? undefined : t('auth:invite.passwordMismatch')) },
        },
        { ...mfaCodeField, show: () => !isNew && invitation.mfaRequired },
      ]}
      actions={({ busy }) => (
        <Button type="submit" loading={busy}>
          {isNew ? t('auth:invite.submit.new') : t('auth:invite.submit.existing')}
        </Button>
      )}
    />
  );
}
