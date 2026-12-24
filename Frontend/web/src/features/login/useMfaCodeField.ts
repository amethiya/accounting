import { useAppTranslation } from '../../shared/i18n/index.js';
import type { FormFieldConfig } from '../../shared/ui/index.js';

/** The input for an authentication code or a (longer) recovery code, shared by the sign-in form and the accept-invitation form (T-0705 B). */
export function useMfaCodeField() {
  const { t } = useAppTranslation('auth');
  return {
    name: 'mfaCode',
    id: 'mfa-code',
    type: 'text',
    label: t('fields.mfaLabel'),
    hint: t('fields.mfaHelp'),
    placeholder: '000000',
    autoComplete: 'one-time-code',
    validation: { maxLength: 24 },
  } satisfies FormFieldConfig<{ mfaCode: string }>;
}
