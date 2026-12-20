import { updateMyProfile } from '../../../shared/api/users.js';
import { isPersistedLocale, setLocale } from '../../../shared/i18n/index.js';
import type { LocaleCode } from '../../../shared/i18n/index.js';
import { useSessionStore } from '../../../shared/model/session.store.js';

/**
 * Changing language (T-0705 D6). Signed in, the choice is saved on the profile first so it follows
 * the user to every device, then applied in place. A save that fails still applies the language
 * here (the local preference); it just will not travel. Signed out, only the local preference applies.
 */
export function useChangeLanguage(): (code: LocaleCode) => Promise<void> {
  return async (code) => {
    if (useSessionStore.getState().status === 'authenticated' && isPersistedLocale(code)) {
      try {
        await updateMyProfile({ locale: code });
      } catch {
        // The language below is still applied for this browser.
      }
    }
    await setLocale(code);
  };
}
