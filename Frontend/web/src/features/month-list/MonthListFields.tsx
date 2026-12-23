import { MONTH_PAPER_KINDS } from '@books/shared';
import type { MonthPaperKind } from '@books/shared';

import { recentPeriods } from '../../entities/customer-paper/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { formatMonth } from '../../shared/lib/dates.js';
import { Checkbox, FormField, Select } from '../../shared/ui/index.js';

export interface MonthListValue {
  kinds: MonthPaperKind[];
  dueDay: number;
  startMonth: string;
}
const DAYS = Array.from({ length: 28 }, (_, i) => String(i + 1));

/** Which papers, by which day, from which month: the same three questions for the whole firm and for one customer. */
export function MonthListFields({ value, onChange, disabled }: { value: MonthListValue; onChange: (value: MonthListValue) => void; disabled: boolean }) {
  const { t, i18n } = useAppTranslation('portal');
  const months = [...new Set([value.startMonth, ...recentPeriods()])].sort().reverse();
  return (
    <>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-sm font-medium text-text">{t('monthList.kinds')}</legend>
        {MONTH_PAPER_KINDS.map((kind) => (
          <Checkbox
            key={kind}
            label={t(`kind.${kind}`)}
            checked={value.kinds.includes(kind)}
            disabled={disabled}
            onChange={(e) => onChange({ ...value, kinds: MONTH_PAPER_KINDS.filter((k) => (k === kind ? e.target.checked : value.kinds.includes(k))) })}
          />
        ))}
        {value.kinds.length === 0 ? (
          <p role="alert" className="text-sm text-danger">
            {t('monthList.kindsMissing')}
          </p>
        ) : null}
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label={t('monthList.dueDay')} hint={t('monthList.dueDayHint')}>
          <Select value={String(value.dueDay)} disabled={disabled} onValueChange={(day) => onChange({ ...value, dueDay: Number(day) })} options={DAYS.map((day) => ({ value: day, label: day }))} />
        </FormField>
        <FormField label={t('monthList.startMonth')} hint={t('monthList.startMonthHint')}>
          <Select value={value.startMonth} disabled={disabled} onValueChange={(startMonth) => onChange({ ...value, startMonth })} options={months.map((month) => ({ value: month, label: formatMonth(month, i18n.language) }))} />
        </FormField>
      </div>
    </>
  );
}
