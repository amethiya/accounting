import { Languages } from 'lucide-react';

import { useChangeLanguage } from './model/useChangeLanguage.js';
import { enabledLocales, useAppTranslation } from '../../shared/i18n/index.js';
import type { LocaleCode } from '../../shared/i18n/index.js';
import {
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from '../../shared/ui/index.js';

/**
 * The "Language" sub-menu in the user menu (T-0501 B). It lists only enabled locales, by
 * their own name, and renders nothing when there is just one, so a build with only English
 * shows no switcher. Switching applies in place with no reload (`setLocale`).
 */
export function LanguageMenuItems() {
  const { t, i18n } = useAppTranslation('shell');
  const changeLanguage = useChangeLanguage();
  const locales = enabledLocales();
  if (locales.length < 2) return null;

  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <Languages className="h-4 w-4" aria-hidden="true" />
        {t('userMenu.language')}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        <DropdownMenuRadioGroup
          value={i18n.language}
          onValueChange={(code) => void changeLanguage(code as LocaleCode)}
        >
          {locales.map((locale) => (
            <DropdownMenuRadioItem key={locale.code} value={locale.code} lang={locale.code === 'hi' ? 'hi' : undefined}>
              {locale.nativeName}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}
