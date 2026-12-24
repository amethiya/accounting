import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { cn } from '../shared/lib/cn.js';
import { Closing } from '../shared/ui/Closing.js';
import { PageIntro } from '../shared/ui/PageIntro.js';
import { ScreenRows } from '../shared/ui/ScreenRows.js';

const ROWS = [
  ['queue', 'review'],
  ['health', 'practice'],
  ['team', 'clients'],
] as const;

const SAMPLE_TOTAL = '₹1,180.00';
/** Full class names, so Tailwind finds them. */
const COLOURS = ['bg-chart-1', 'bg-chart-2', 'bg-chart-4', 'bg-chart-5'];

/** The app and a printed invoice in a firm's own colour. One click shows what rebranding means. */
function BrandDemo() {
  const { t } = useTranslation('pages');
  const [colour, setColour] = useState(1);
  const fill = COLOURS[colour] ?? COLOURS[0];
  return (
    <div>
      <div className="grid grid-cols-[3fr_2fr] items-end gap-4 sm:gap-6" aria-hidden="true">
        <div className="flex overflow-hidden rounded-lg border border-border bg-surface shadow-lg">
          <div className={cn('w-1/4 p-3 transition-colors duration-slower', fill)}>
            <div className="h-6 w-6 rounded bg-surface" />
          </div>
          <div className="flex-1 p-4 sm:p-6">
            <p className="text-lg font-bold">{t('accountants.brand.sampleName')}</p>
            <p className="text-sm text-text-muted">{t('accountants.brand.sampleLine')}</p>
            <div className="mt-5 h-2 rounded-full bg-surface-muted" />
            <div className="mt-3 h-2 w-2/3 rounded-full bg-surface-muted" />
            <span className={cn('mt-6 inline-block rounded-md px-3 py-2 text-sm font-semibold text-primary-foreground transition-colors duration-slower', fill)}>
              {t('accountants.brand.sampleButton')}
            </span>
          </div>
        </div>
        <div className="rounded border border-border bg-surface p-4 shadow-lg">
          <div className={cn('h-1.5 rounded-full transition-colors duration-slower', fill)} />
          <p className="mt-3 text-sm font-bold">{t('accountants.brand.sampleName')}</p>
          <p className="text-xs text-text-muted">{t('accountants.brand.invoice')}</p>
          {[0, 1, 2].map((n) => (
            <div key={n} className="mt-3 flex justify-between gap-4">
              <span className="h-1.5 w-1/2 rounded-full bg-surface-muted" />
              <span className="h-1.5 w-1/5 rounded-full bg-surface-muted" />
            </div>
          ))}
          <p className="mt-4 flex justify-between border-t border-border pt-2 text-xs font-bold tabular-nums">
            <span>{t('accountants.brand.total')}</span>
            <span>{SAMPLE_TOTAL}</span>
          </p>
        </div>
      </div>
      <p className="mt-8 text-md font-medium">{t('accountants.brand.note')}</p>
      <div className="mt-3 flex gap-3">
        {COLOURS.map((c, i) => (
          <button
            key={c}
            type="button"
            aria-pressed={i === colour}
            aria-label={t('accountants.brand.colour', { n: i + 1 })}
            onClick={() => setColour(i)}
            className={cn('h-11 w-11 rounded-full border-4', c, i === colour ? 'border-text' : 'border-surface')}
          />
        ))}
      </div>
    </div>
  );
}

export function AccountantsPage() {
  const { t } = useTranslation('pages');
  return (
    <>
      <PageIntro title={t('accountants.title')} lead={t('accountants.lead')} />
      <ScreenRows rows={ROWS.map(([id, screen]) => ({ id, screen, title: t(`accountants.${id}.title`), body: t(`accountants.${id}.body`), alt: t(`accountants.${id}.alt`) }))} />
      <section className="border-t border-border bg-background">
        <div className="page grid items-center gap-12 py-16 md:py-24 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div>
            <h2 className="text-h2 font-semibold">{t('accountants.brand.title')}</h2>
            <p className="mt-4 max-w-prose text-body text-text-muted">{t('accountants.brand.body')}</p>
          </div>
          <BrandDemo />
        </div>
      </section>
      <Closing />
    </>
  );
}
