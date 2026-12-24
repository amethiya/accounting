import { PORTAL_PASSWORD_DAYS, mobileOf, whatsappUrl } from '@books/shared';
import { useCallback } from 'react';

import { useBrandMeta, useTheme } from '../../shared/hooks/useTheme.js';
import { useAppTranslation } from '../../shared/i18n/index.js';

export interface SharedLogin {
  fullName: string;
  loginId: string;
  /** Null when the person keeps the password they already have. */
  password: string | null;
}

/** The text the accountant sends to the customer, and the WhatsApp chat it opens in. The accountant presses send there. */
export function useLoginMessage() {
  const { t } = useAppTranslation('portal');
  const productName = useTheme().name;
  const { appUrl } = useBrandMeta();
  const messageOf = useCallback(
    ({ fullName, loginId, password }: SharedLogin) => {
      const common = { fullName, loginId, productName, url: `${appUrl ?? window.location.origin}/login` };
      return password === null ? t('logins.messageSamePassword', common) : t('logins.message', { ...common, password, days: PORTAL_PASSWORD_DAYS });
    },
    [t, productName, appUrl],
  );
  const whatsappOf = useCallback(
    (login: SharedLogin) => {
      const mobile = mobileOf(login.loginId);
      return whatsappUrl(mobile ? `91${mobile}` : null, messageOf(login));
    },
    [messageOf],
  );
  return { messageOf, whatsappOf };
}
