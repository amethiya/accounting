import { useEffect } from 'react';

import { getDocumentDefaults } from '../../shared/api/settings.js';
import { getMyProfile } from '../../shared/api/users.js';
import { applyDefaultLocale, isEnabledLocale } from '../../shared/i18n/index.js';
import { useSessionStore } from '../../shared/model/session.store.js';

/**
 * Language precedence (plan section 6, T-0903 D7): the user's own saved language, then the
 * company's default, then the brand's, then English. Whenever the acting context settles on a
 * company, a user with no saved language (`/me/profile`) gets that company's default language.
 * A saved choice is never touched here (it is applied at sign-in by the AuthProvider), and the
 * company default is shown without being remembered as the user's own choice.
 */
export function CompanyLanguageSync() {
  const companyId = useSessionStore((state) => {
    const context = state.actingContext ?? state.resolvedContext;
    return context?.kind === 'company' ? context.companyId : null;
  });
  const ready = useSessionStore((state) => state.status === 'authenticated' && state.contextStatus === 'ready');
  const epoch = useSessionStore((state) => state.sessionEpoch);

  useEffect(() => {
    if (!ready || companyId === null) return;
    let cancelled = false;
    void (async () => {
      try {
        const profile = await getMyProfile();
        if (cancelled || profile.locale) return;
        const defaults = await getDocumentDefaults();
        if (cancelled || !isEnabledLocale(defaults.defaultLocale)) return;
        await applyDefaultLocale(defaults.defaultLocale);
      } catch {
        // The language stays as it is; nothing here may block the app.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ready, companyId, epoch]);

  return null;
}
