import type { RecurringUnit } from '@books/shared';
import { useId } from 'react';
import type { ReactNode } from 'react';

import type { FormErrors, ScheduleState } from '../../../entities/recurring-schedule/index.js';
import { enumLabel, useAppTranslation, useFieldErrorText } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { FormGrid, Input, SectionCard, Select } from '../../../shared/ui/index.js';

export interface RecurringScheduleFormProps {
  value: ScheduleState;
  onChange: (next: ScheduleState) => void;
  errors: FormErrors;
  disabled?: boolean | undefined;
  /** The server's next run dates for the saved profile; shown as a read-only preview. Absent until the first save. */
  upcoming?: readonly string[] | undefined;
  /** Wording for what the profile creates, when it is not invoices (recurring expenses, T-1513). Each falls back to neutral wording from the `common` namespace. */
  labels?: RecurringScheduleLabels | undefined;
}

export interface RecurringScheduleLabels {
  draftsOnly?: string;
  endAfterCount?: string;
  maxOccurrences?: string;
  upcomingTitle?: string;
  upcomingNone?: string;
}

const UNITS: readonly RecurringUnit[] = ['week', 'month', 'year'];
const END_KINDS = ['never', 'date', 'count'] as const;

/**
 * The schedule section of a recurring profile (T-1313 D5): repeat every N weeks, months or years, the day of the month
 * (month and year), the start date, and how it ends (never, on a date, after N invoices). The "Next 6 invoice dates"
 * preview comes from the server's `upcoming` after a save; no schedule maths is done here (one schedule
 * implementation, T-1306 D2). Copy states plainly that generated invoices are drafts and never sent or posted.
 */
export function RecurringScheduleForm({ value, onChange, errors, disabled, upcoming, labels }: RecurringScheduleFormProps) {
  const { t } = useAppTranslation(['common', 'enums']);
  const fieldError = useFieldErrorText();
  const baseId = useId();
  const off = disabled === true;
  const patch = (next: Partial<ScheduleState>) => onChange({ ...value, ...next });
  const datedUnit = value.unit !== 'week';
  const unitOptions = UNITS.map((u) => ({ value: u, label: enumLabel(t, 'recurringUnit', u) }));
  const endOptions = END_KINDS.map((k) => ({ value: k, label: k === 'count' && labels?.endAfterCount ? labels.endAfterCount : t(`common:recurring.schedule.end.${k}`) }));

  return (
    <SectionCard title={t('common:recurring.schedule.title')} description={labels?.draftsOnly ?? t('common:recurring.draftsOnly')}>
      <FormGrid columns={2} className="lg:grid-cols-4">
        <Field label={t('common:recurring.schedule.every')} error={fieldError(errors['schedule.every'])} id={`${baseId}-every`}>
          <Input
            id={`${baseId}-every`}
            inputMode="numeric"
            value={value.every}
            maxLength={2}
            disabled={disabled}
            autoComplete="off"
            onChange={(e) => patch({ every: e.target.value.replace(/\D/g, '') })}
            aria-invalid={Boolean(errors['schedule.every'])}
          />
        </Field>
        <Field label={t('common:recurring.schedule.unit')} id={`${baseId}-unit`}>
          <Select
            id={`${baseId}-unit`}
            options={unitOptions}
            value={value.unit}
            disabled={off}
            onValueChange={(u) => patch({ unit: u === 'week' || u === 'year' ? u : 'month' })}
          />
        </Field>
        {datedUnit ? (
          <Field label={t('common:recurring.schedule.dayOfMonth')} error={fieldError(errors['schedule.dayOfMonth'])} id={`${baseId}-day`}>
            <Input
              id={`${baseId}-day`}
              inputMode="numeric"
              value={value.dayOfMonth}
              maxLength={2}
              disabled={disabled}
              autoComplete="off"
              placeholder={t('common:recurring.schedule.dayOfMonthPlaceholder')}
              onChange={(e) => patch({ dayOfMonth: e.target.value.replace(/\D/g, '') })}
              aria-invalid={Boolean(errors['schedule.dayOfMonth'])}
            />
            <span className="text-xs text-text-muted">{t('common:recurring.schedule.dayOfMonthHint')}</span>
          </Field>
        ) : null}
        <Field label={t('common:recurring.schedule.startDate')} error={fieldError(errors['schedule.startDate'])} id={`${baseId}-start`}>
          <Input
            id={`${baseId}-start`}
            type="date"
            value={value.startDate}
            disabled={disabled}
            onChange={(e) => patch({ startDate: e.target.value })}
            aria-invalid={Boolean(errors['schedule.startDate'])}
          />
        </Field>
        <Field label={t('common:recurring.schedule.endLabel')} id={`${baseId}-end`}>
          <Select
            id={`${baseId}-end`}
            options={endOptions}
            value={value.endKind}
            disabled={off}
            onValueChange={(k) => patch({ endKind: k === 'date' || k === 'count' ? k : 'never' })}
          />
        </Field>
        {value.endKind === 'date' ? (
          <Field label={t('common:recurring.schedule.endDate')} error={fieldError(errors['schedule.endDate'])} id={`${baseId}-enddate`}>
            <Input
              id={`${baseId}-enddate`}
              type="date"
              value={value.endDate}
              min={value.startDate}
              disabled={disabled}
              onChange={(e) => patch({ endDate: e.target.value })}
              aria-invalid={Boolean(errors['schedule.endDate'])}
            />
          </Field>
        ) : null}
        {value.endKind === 'count' ? (
          <Field label={labels?.maxOccurrences ?? t('common:recurring.schedule.maxOccurrences')} error={fieldError(errors['schedule.maxOccurrences'])} id={`${baseId}-max`}>
            <Input
              id={`${baseId}-max`}
              inputMode="numeric"
              value={value.maxOccurrences}
              maxLength={4}
              disabled={disabled}
              autoComplete="off"
              onChange={(e) => patch({ maxOccurrences: e.target.value.replace(/\D/g, '') })}
              aria-invalid={Boolean(errors['schedule.maxOccurrences'])}
            />
          </Field>
        ) : null}
      </FormGrid>
      <div className="mt-4 flex flex-col gap-1 border-t border-border pt-3" data-testid="upcoming-dates">
        <p className="text-sm font-medium text-text">{labels?.upcomingTitle ?? t('common:recurring.schedule.upcomingTitle')}</p>
        {upcoming && upcoming.length > 0 ? (
          <ol className="flex flex-wrap gap-2">
            {upcoming.map((d, i) => (
              <li key={`${d}-${i}`} className="rounded-md border border-border bg-surface-muted px-2 py-1 text-sm tabular-nums text-text">
                {formatDate(d)}
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-text-muted">
            {upcoming ? (labels?.upcomingNone ?? t('common:recurring.schedule.upcomingNone')) : t('common:recurring.schedule.upcomingAfterSave')}
          </p>
        )}
      </div>
    </SectionCard>
  );
}

function Field({ label, error, id, children }: { label: string; error?: string | undefined; id: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium text-text">
        {label}
      </label>
      {children}
      {error ? <span className="text-xs text-danger">{error}</span> : null}
    </div>
  );
}
