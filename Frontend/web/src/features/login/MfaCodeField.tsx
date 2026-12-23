import { forwardRef } from 'react';
import type { InputHTMLAttributes } from 'react';

import { useAppTranslation } from '../../shared/i18n/index.js';
import { Input, Label } from '../../shared/ui/index.js';

/** The authentication-code field shared by the sign-in form and the accept-invitation form (T-0705 B). */
export const MfaCodeField = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>((props, ref) => {
  const { t } = useAppTranslation('auth');
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor="mfa-code">{t('fields.mfaLabel')}</Label>
      <p className="text-sm text-text-muted">{t('fields.mfaHelp')}</p>
      <Input
        id="mfa-code"
        autoCapitalize="characters"
        spellCheck={false}
        autoComplete="one-time-code"
        maxLength={24}
        placeholder="000000"
        ref={ref}
        {...props}
      />
    </div>
  );
});
MfaCodeField.displayName = 'MfaCodeField';
