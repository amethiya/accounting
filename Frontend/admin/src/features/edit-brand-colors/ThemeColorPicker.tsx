import { isHexColor } from '@books/shared';
import { THEME_COLORS } from '@books/theme/palette';
import { Check } from 'lucide-react';
import { useEffect, useState } from 'react';

import { useAppTranslation } from '../../shared/i18n/index.js';
import { FormField, Input, cn } from '../../shared/ui/index.js';

export interface ThemeColorPickerProps {
  /** The brand's main colour now, `#RRGGBB`. */
  value: string;
  onChange: (hex: string) => void;
}

/** The one place to change the look: a ready-made colour or any other, and every screen follows. */
export function ThemeColorPicker({ value, onChange }: ThemeColorPickerProps) {
  const { t } = useAppTranslation('branding');
  const [typed, setTyped] = useState(value);
  useEffect(() => setTyped(value), [value]);
  const current = value.toUpperCase();

  const type = (next: string) => {
    setTyped(next);
    if (isHexColor(next)) onChange(next);
  };

  return (
    <div className="flex flex-col gap-4">
      <div role="group" aria-label={t('themeColor.choices')} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {THEME_COLORS.map((color) => {
          const active = color.value === current;
          return (
            <button
              key={color.id}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(color.value)}
              className={cn(
                'flex min-h-10 items-center gap-2 rounded-md border px-3 py-2 text-left text-sm font-medium text-text transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60',
                active ? 'border-primary bg-highlight' : 'border-border',
              )}
            >
              <span aria-hidden="true" className="h-5 w-5 shrink-0 rounded-full" style={{ backgroundColor: color.value }} />
              <span className="flex-1">{t(`themeColor.names.${color.id}`)}</span>
              {active ? <Check aria-hidden="true" className="h-4 w-4 text-primary" /> : null}
            </button>
          );
        })}
      </div>
      <div className="flex items-end gap-2">
        <input
          type="color"
          aria-label={t('themeColor.pick')}
          value={isHexColor(value) ? value.toLowerCase() : undefined}
          onChange={(e) => onChange(e.target.value)}
          className="h-10 w-12 shrink-0 cursor-pointer rounded-md border border-border-strong bg-surface p-1"
        />
        <FormField label={t('themeColor.own')} className="w-40">
          <Input value={typed} maxLength={7} placeholder={t('colors.hexPlaceholder')} onChange={(e) => type(e.target.value)} />
        </FormField>
      </div>
      <p className="text-sm text-text-muted">{t('themeColor.note')}</p>
    </div>
  );
}
