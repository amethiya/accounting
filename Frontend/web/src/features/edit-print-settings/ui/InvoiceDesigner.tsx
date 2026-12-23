import { PRINT_LAYOUTS, PRINT_PARTS, PRINT_TEXT_SIZES } from '@books/shared';
import type { PrintDesign, PrintLayout, PrintTextSize } from '@books/shared';
import { THEME_COLORS } from '@books/theme/palette';
import { Check } from 'lucide-react';

import { useSettingsTranslation } from '../../../shared/i18n/index.js';
import { Checkbox, SegmentedControl, cn } from '../../../shared/ui/index.js';

const CHOICE = 'rounded-md border text-left text-sm text-text transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60';
const picked = (on: boolean): string => (on ? 'border-primary bg-highlight' : 'border-border');

/** A tiny drawing of each layout, in the app's own colours. */
function LayoutSketch({ layout }: { layout: PrintLayout }) {
  const line = 'h-0.5 rounded-full bg-border-strong';
  return (
    <span aria-hidden="true" className={cn('flex h-20 w-full flex-col gap-1.5 overflow-hidden rounded-sm border bg-surface p-1.5', layout === 'boxed' ? 'border-border-strong' : 'border-border')}>
      <span className={cn('flex h-4 items-center justify-between', layout === 'banner' && '-mx-1.5 -mt-1.5 h-5 bg-primary px-1.5', layout === 'boxed' && 'justify-center border-b border-border-strong pb-1')}>
        <span className={cn('h-1 w-6 rounded-full', layout === 'banner' ? 'bg-primary-foreground' : 'bg-primary')} />
        {layout === 'boxed' ? null : <span className={cn('h-1 w-4 rounded-full', layout === 'banner' ? 'bg-primary-foreground' : 'bg-primary')} />}
      </span>
      {layout === 'classic' ? <span className="h-px bg-primary" /> : null}
      <span className={cn('h-2 shrink-0', layout === 'classic' && 'bg-primary', layout === 'banner' && 'bg-primary-subtle', layout === 'boxed' && 'border border-border-strong', layout === 'minimal' && 'border-b border-primary')} />
      <span className={line} />
      <span className={line} />
      <span className={cn('ml-auto h-2 w-8 shrink-0', layout === 'banner' ? 'bg-primary' : layout === 'minimal' ? 'border-b border-primary' : 'bg-primary-subtle')} />
    </span>
  );
}

export interface InvoiceDesignerProps {
  value: PrintDesign;
  onChange: (design: PrintDesign) => void;
  disabled: boolean;
}

/** Layout, colour, text size and the parts to print. What GST law asks for is not on the list, so it cannot be left out. */
export function InvoiceDesigner({ value, onChange, disabled }: InvoiceDesignerProps) {
  const { t } = useSettingsTranslation();
  const set = (patch: Partial<PrintDesign>) => onChange({ ...value, ...patch });
  const color = value.color?.toUpperCase() ?? null;
  return (
    <div className="flex flex-col gap-6">
      <div role="group" aria-label={t('settings:print.design.layout')} className="flex flex-col gap-2">
        <p className="text-sm font-medium text-text">{t('settings:print.design.layout')}</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {PRINT_LAYOUTS.map((layout) => (
            <button key={layout} type="button" disabled={disabled} aria-pressed={value.layout === layout} onClick={() => set({ layout })} className={cn(CHOICE, 'flex flex-col gap-2 p-2', picked(value.layout === layout))}>
              <LayoutSketch layout={layout} />
              <span className="flex w-full items-center justify-between font-medium">
                {t(`settings:print.design.layouts.${layout}`)}
                {value.layout === layout ? <Check aria-hidden="true" className="h-4 w-4 text-primary" /> : null}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div role="group" aria-label={t('settings:print.design.color')} className="flex flex-col gap-2">
        <p className="text-sm font-medium text-text">{t('settings:print.design.color')}</p>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={disabled} aria-pressed={color === null} onClick={() => set({ color: null })} className={cn(CHOICE, 'min-h-10 px-3 font-medium', picked(color === null))}>
            {t('settings:print.design.appColor')}
          </button>
          {THEME_COLORS.map((c) => (
            <button
              key={c.id}
              type="button"
              disabled={disabled}
              aria-label={t(`settings:print.design.colors.${c.id}`)}
              title={t(`settings:print.design.colors.${c.id}`)}
              aria-pressed={color === c.value}
              onClick={() => set({ color: c.value })}
              className={cn(CHOICE, 'flex h-10 w-10 items-center justify-center', picked(color === c.value))}
            >
              <span aria-hidden="true" className="h-6 w-6 rounded-full" style={{ backgroundColor: c.value }} />
            </button>
          ))}
          <label className="flex min-h-10 items-center gap-2 text-sm text-text">
            <input
              type="color"
              disabled={disabled}
              value={(value.color ?? THEME_COLORS[0].value).toLowerCase()}
              onChange={(e) => set({ color: e.target.value.toUpperCase() })}
              className="h-10 w-12 shrink-0 cursor-pointer rounded-md border border-border-strong bg-surface p-1"
            />
            {t('settings:print.design.ownColor')}
          </label>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium text-text">{t('settings:print.design.textSize')}</p>
        <SegmentedControl
          aria-label={t('settings:print.design.textSize')}
          options={PRINT_TEXT_SIZES.map((size) => ({ value: size, label: t(`settings:print.design.sizes.${size}`), disabled }))}
          value={value.textSize}
          onValueChange={(v) => set({ textSize: v as PrintTextSize })}
        />
      </div>

      <div role="group" aria-label={t('settings:print.design.parts')} className="flex flex-col gap-3">
        <div>
          <p className="text-sm font-medium text-text">{t('settings:print.design.parts')}</p>
          <p className="text-sm text-text-muted">{t('settings:print.design.partsHint')}</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {PRINT_PARTS.map((part) => (
            <Checkbox key={part} label={t(`settings:print.design.part.${part}`)} checked={value.parts[part]} onChange={(e) => set({ parts: { ...value.parts, [part]: e.target.checked } })} />
          ))}
        </div>
      </div>
    </div>
  );
}
