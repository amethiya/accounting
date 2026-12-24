import { z } from 'zod';

import type { LoginRequest } from '../../../shared/api/index.js';
import { translateApiError, useAppTranslation } from '../../../shared/i18n/index.js';
import { Alert, Button, Form, asTyped } from '../../../shared/ui/index.js';

interface Values {
  email: string;
  password: string;
  mfaCode: string;
}

/** UI-demo only — no backend account exists yet behind these credentials. */
const SAMPLE_CREDENTIALS: Values = { email: 'admin-demo@booksERP.dev', password: 'Demo@1234', mfaCode: '' };

interface CredentialsFormProps {
  needsMfaCode: boolean;
  onSubmit: (values: LoginRequest) => void;
  isSubmitting: boolean;
  error: unknown;
}

/**
 * Single-call login form: `mfaCode` rides on the same request as the
 * credentials (auth.schema.ts). The code field only appears once a first
 * attempt came back `{ mfaRequired: true }`.
 */
export function CredentialsForm({ needsMfaCode, onSubmit, isSubmitting, error }: CredentialsFormProps) {
  const { t } = useAppTranslation('auth');

  return (
    <Form
      className="gap-4"
      bodyClassName="gap-4"
      columns={1}
      initialValues={{ email: '', password: '', mfaCode: '' }}
      toBody={asTyped}
      onSubmit={(values: Values) => onSubmit({ ...values, mfaCode: values.mfaCode || undefined })}
      notice={error ? <Alert tone="danger" title={t('signIn.errorTitle')} description={translateApiError(error)} /> : null}
      fields={[
        {
          name: 'email',
          id: 'email',
          type: 'email',
          label: t('fields.email'),
          autoComplete: 'username',
          disabled: needsMfaCode,
          validation: { custom: (value) => (z.string().email().safeParse(value).success ? undefined : t('validation.emailInvalid')) },
        },
        {
          name: 'password',
          id: 'password',
          type: 'password',
          label: t('fields.password'),
          autoComplete: 'current-password',
          disabled: needsMfaCode,
          validation: { custom: (value) => (value === '' ? t('validation.passwordRequired') : undefined) },
        },
        {
          name: 'mfaCode',
          id: 'mfa-code',
          type: 'text',
          label: t('fields.mfaLabel'),
          hint: t('fields.mfaHelp'),
          placeholder: '000000',
          inputMode: 'numeric',
          autoComplete: 'one-time-code',
          autoFocus: true,
          show: () => needsMfaCode,
          validation: { maxLength: 10 },
        },
      ]}
      actions={({ set }) => (
        <>
          <Button type="submit" className="w-full" loading={isSubmitting}>
            {isSubmitting ? t('signIn.submitting') : needsMfaCode ? t('signIn.verify') : t('signIn.submit')}
          </Button>
          {needsMfaCode ? null : (
            <button
              type="button"
              className="text-center text-xs text-text-muted underline-offset-2 hover:text-primary hover:underline"
              onClick={() => set(SAMPLE_CREDENTIALS)}
            >
              {t('sample', { email: SAMPLE_CREDENTIALS.email })}
            </button>
          )}
        </>
      )}
    />
  );
}
