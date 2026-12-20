import { Monitor, Moon, Sun } from 'lucide-react';

import { useThemeMode } from '../../shared/hooks/useThemeMode.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import type { ThemeModePreference } from '../../shared/lib/theme-mode.js';
import { DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem } from '../../shared/ui/index.js';

const THEME_MODE_OPTIONS: Array<{ value: ThemeModePreference; Icon: typeof Sun }> = [
  { value: 'light', Icon: Sun },
  { value: 'dark', Icon: Moon },
  { value: 'system', Icon: Monitor },
];

/**
 * The theme-mode switcher (T-0311 D1) — a `features/` slice per HANDOFF §4.2
 * (a user action with business meaning: restyling the whole app), dropped
 * into `UserMenu` (a `widgets/` component, above `features/`) under an
 * "Appearance" label. Built only from `shared/` — `useThemeMode()` and
 * `packages/ui`'s Radix `DropdownMenuRadioGroup` — so the FSD import
 * direction stays intact. Switching applies instantly (no reload, no layout
 * shift — `useThemeMode`/`applyMode` just flip CSS variables) and the menu
 * stays open, matching Radix's default radio-item behaviour.
 */
export function ThemeModeMenuItems() {
  const { preference, setPreference } = useThemeMode();
  const { t } = useAppTranslation('shell');

  return (
    <>
      <DropdownMenuLabel>{t('userMenu.appearance')}</DropdownMenuLabel>
      <DropdownMenuRadioGroup
        value={preference}
        onValueChange={(value) => setPreference(value as ThemeModePreference)}
      >
        {THEME_MODE_OPTIONS.map(({ value, Icon }) => (
          <DropdownMenuRadioItem key={value} value={value}>
            <Icon className="mr-2 h-4 w-4" aria-hidden="true" />
            {t(`userMenu.theme.${value}`)}
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
    </>
  );
}
