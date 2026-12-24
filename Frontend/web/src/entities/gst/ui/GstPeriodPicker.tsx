import { isPeriodAllowed } from '@books/shared';

import { htmlLang, useGstTranslation } from '../../../shared/i18n/index.js';
import { todayIso } from '../../../shared/lib/dates.js';
import { Select, SegmentedControl, cn } from '../../../shared/ui/index.js';
import { availableFinancialYears, convertPeriod, fyLabel, fyStartOf, periodKind, periodsOfYear } from '../model/period.js';

export interface GstPeriodPickerProps {
  value: string;
  onChange: (period: string) => void;
  className?: string;
  /** GSTR-2B is a monthly statement: hide the Month / Quarter switch and offer months only (T-1913 D2). */
  monthsOnly?: boolean;
}

/** Month / Quarter, financial year, then the period chips. Future periods are disabled. Shared by every GST page (T-1911 D2). */
export function GstPeriodPicker({ value, onChange, className, monthsOnly = false }: GstPeriodPickerProps) {
  const { t, i18n } = useGstTranslation();
  const today = todayIso();
  const kind = periodKind(value);
  const fy = fyStartOf(value);
  const language = htmlLang(i18n.language);
  const choices = periodsOfYear(kind, fy, today, language);
  const years = availableFinancialYears(today);

  const changeYear = (next: string) => {
    const year = Number(next);
    const equivalent = kind === 'month' ? value.replace(/^\d{4}/, '') : '';
    void equivalent;
    const pool = periodsOfYear(kind, year, today, language).filter((c) => !c.disabled);
    const same = pool.find((c) => c.period.slice(5) === value.slice(5) && kind === 'quarter');
    const pick = same ?? pool[pool.length - 1];
    if (pick) onChange(pick.period);
  };

  return (
    <div className={cn('flex flex-col gap-3 rounded-lg border border-border bg-surface p-3 sm:flex-row sm:flex-wrap sm:items-center', className)}>
      {monthsOnly ? null : <SegmentedControl
        aria-label={t('gst:period.kindLabel')}
        value={kind}
        onValueChange={(next) => onChange(convertPeriod(value, next === 'quarter' ? 'quarter' : 'month', today))}
        options={[
          { value: 'month', label: t('gst:period.month') },
          { value: 'quarter', label: t('gst:period.quarter') },
        ]}
      />}
      <Select
        aria-label={t('gst:period.yearLabel')}
        className="w-full sm:w-40"
        value={String(fy)}
        onValueChange={changeYear}
        options={years.map((y) => ({ value: String(y), label: t('gst:period.fy', { year: fyLabel(y) }) }))}
      />
      <div role="group" aria-label={t('gst:period.chipsLabel')} className="flex flex-wrap gap-1.5">
        {choices.map((choice) => {
          const selected = choice.period === value;
          return (
            <button
              key={choice.period}
              type="button"
              disabled={choice.disabled || !isPeriodAllowed(choice.period, today)}
              aria-pressed={selected}
              onClick={() => onChange(choice.period)}
              className={cn(
                'min-w-12 rounded-md border px-2.5 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                selected
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-surface text-text hover:bg-surface-muted',
                'disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-surface',
              )}
            >
              {choice.short}
            </button>
          );
        })}
      </div>
    </div>
  );
}
