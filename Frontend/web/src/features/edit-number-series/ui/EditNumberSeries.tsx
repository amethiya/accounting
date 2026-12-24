import {
  SERIES_PREFIX_PATTERN,
  seriesStartValue,
} from '@books/shared';
import type { NumberSeriesSettingsView } from '@books/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';

import {
  START_DIGITS,
  SeriesPreview,
  exceedsLimit,
  formatSeriesNumber,
  seriesLabel,
  seriesNumberLength,
} from '../../../entities/number-series/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { putSeriesTemplate, putYearSeries, settingsKeys } from '../../../shared/api/settings.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { translateApiError, translateFieldIssue, useSettingsTranslation } from '../../../shared/i18n/index.js';
import { withDefined } from '../../../shared/lib/optional-props.js';
import { Alert, Button, FormField, Input, SectionCard, Select, StatusChip, cn, rowChangedClass, rowSettledClass, toast } from '../../../shared/ui/index.js';

type Template = NumberSeriesSettingsView['templates'][number];
type YearRow = NumberSeriesSettingsView['years'][number]['series'][number];

const PREFIX_REASONS = ['NUMBERING_PREFIX_TAKEN', 'NUMBERING_NUMBER_TOO_LONG'];

interface RowValues {
  prefix: string;
  padWidth: string;
  startValue: string;
}

interface RowCheck {
  prefix?: string;
  padWidth?: string;
  startValue?: string;
  preview: string | null;
  valid: boolean;
}

/** Local validation and the live preview; the server's answer stays the authority. */
function checkRow(
  t: ReturnType<typeof useSettingsTranslation>['t'],
  values: RowValues,
  token: string,
  maxLength: number | null,
  withStart: boolean,
): RowCheck {
  const out: RowCheck = { preview: null, valid: true };
  const pad = values.padWidth === '' ? NaN : Number(values.padWidth);
  if (!SERIES_PREFIX_PATTERN.test(values.prefix.trim())) {
    out.prefix = values.prefix.trim() === '' ? t('validation:code.REQUIRED') : t('validation:code.FORMAT_INVALID');
  }
  if (!Number.isInteger(pad) || pad < 1) out.padWidth = t('validation:code.TOO_SMALL', { min: 1 });
  else if (pad > 10) out.padWidth = t('validation:code.TOO_LARGE', { max: 10 });
  if (withStart && !seriesStartValue.safeParse(values.startValue).success) {
    out.startValue = values.startValue === '' ? t('validation:code.REQUIRED') : t('validation:code.DIGITS_ONLY');
  }
  if (!out.prefix && !out.padWidth && !out.startValue) {
    const start = withStart ? values.startValue : '1';
    const length = seriesNumberLength(values.prefix.trim(), token, start, pad);
    out.preview = formatSeriesNumber(values.prefix.trim(), token, start, pad);
    if (exceedsLimit(length, maxLength)) {
      out.prefix = t('settings:numberSeries.tooLong', { length, max: maxLength ?? 0 });
    }
  }
  out.valid = !out.prefix && !out.padWidth && !out.startValue;
  return out;
}

function serverText(error: ApiError | null, field: string, reasons: readonly string[]): string | undefined {
  if (!error) return undefined;
  if (error.reason && reasons.includes(error.reason)) return translateApiError(error);
  const issue = error.fieldIssues?.[field]?.[0];
  return issue ? translateFieldIssue(issue, undefined) : undefined;
}

interface SeriesRowProps {
  seriesKey: string;
  labelKey: string;
  initial: RowValues;
  token: string;
  maxLength: number | null;
  /** The year rows carry a start number; template rows do not. */
  withStart: boolean;
  canEdit: boolean;
  /** Read-only note shown instead of inputs' save (Q-NUM-07 A). */
  lockedNote?: string | undefined;
  facts?: { label: string; value: string }[];
  flash: 'changed' | 'settled' | null;
  gstHint: boolean;
  save: (values: RowValues) => Promise<void>;
}

function SeriesRow({ seriesKey, labelKey, initial, token, maxLength, withStart, canEdit, lockedNote, facts, flash, gstHint, save }: SeriesRowProps) {
  const { t } = useSettingsTranslation();
  const [values, setValues] = useState<RowValues>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [submitted, setSubmitted] = useState(false);

  // The parent remounts this row (via its key) when the server's numbers change, so `initial` seeds fresh state.

  const label = seriesLabel(t, labelKey, seriesKey);
  const readOnly = !canEdit || lockedNote !== undefined;
  const check = useMemo(() => checkRow(t, values, token, maxLength, withStart), [t, values, token, maxLength, withStart]);
  const dirty = values.prefix !== initial.prefix || values.padWidth !== initial.padWidth || values.startValue !== initial.startValue;

  const set = (key: keyof RowValues, value: string) => {
    setError(null);
    setValues((current) => ({ ...current, [key]: value }));
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    if (!check.valid) return;
    setBusy(true);
    setError(null);
    try {
      await save(values);
    } catch (caught) {
      if (caught instanceof ApiError) setError(caught);
      else throw caught;
    } finally {
      setBusy(false);
    }
  }

  const showLocalPrefix = check.prefix !== undefined && (submitted || values.prefix !== initial.prefix);
  const banner = error && !serverText(error, 'prefix', PREFIX_REASONS) && !error.fieldIssues ? error : null;

  return (
    <li className={cn('p-4 transition-colors', flash === 'changed' && rowChangedClass, flash === 'settled' && rowSettledClass)}>
      <form noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-3" aria-label={label}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h4 className="text-sm font-semibold text-text">{label}</h4>
          <span className="flex flex-wrap items-center gap-2">
            {dirty && !readOnly ? <StatusChip tone="warning">{t('settings:unsaved')}</StatusChip> : null}
            {gstHint ? <span className="text-xs text-text-subtle">{t('settings:numberSeries.gstHint', { max: maxLength ?? 16 })}</span> : null}
          </span>
        </div>
        {banner ? <Alert tone="danger" title={translateApiError(banner)} /> : null}
        <div className={cn('grid grid-cols-1 gap-3 sm:grid-cols-2', withStart ? 'lg:grid-cols-[1fr_7rem_9rem_1fr]' : 'lg:grid-cols-[1fr_7rem_1fr]')}>
          <FormField
            id={`np-${seriesKey}-${withStart ? 'y' : 't'}-prefix`}
            label={t('settings:numberSeries.field.prefix')}
            {...withDefined('error', (showLocalPrefix ? check.prefix : undefined) ?? serverText(error, 'prefix', PREFIX_REASONS))}
          >
            <Input
              value={values.prefix}
              disabled={readOnly}
              maxLength={10}
              autoCapitalize="characters"
              onChange={(e) => set('prefix', e.target.value.toUpperCase())}
            />
          </FormField>
          <FormField
            id={`np-${seriesKey}-${withStart ? 'y' : 't'}-pad`}
            label={t('settings:numberSeries.field.padWidth')}
            {...withDefined('error', submitted || dirty ? check.padWidth : undefined)}
          >
            <Input inputMode="numeric" maxLength={2} value={values.padWidth} disabled={readOnly} onChange={(e) => set('padWidth', e.target.value.replace(/\D/g, ''))} />
          </FormField>
          {withStart ? (
            <FormField
              id={`np-${seriesKey}-y-start`}
              label={t('settings:numberSeries.field.startValue')}
              {...withDefined('error', (submitted || dirty ? check.startValue : undefined) ?? serverText(error, 'startValue', []))}
            >
              <Input
                inputMode="numeric"
                maxLength={9}
                value={values.startValue}
                disabled={readOnly}
                onChange={(e) => START_DIGITS.test(e.target.value) && set('startValue', e.target.value)}
              />
            </FormField>
          ) : null}
          {lockedNote === undefined ? <SeriesPreview value={check.preview} example={!withStart} className="self-end pb-2" /> : null}
        </div>
        {facts && facts.length > 0 ? (
          <dl className="grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-3">
            {facts.map((fact) => (
              <div key={fact.label} className="flex flex-col">
                <dt className="text-xs text-text-subtle">{fact.label}</dt>
                <dd className="font-mono text-text">{fact.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        {lockedNote ? <p className="text-sm text-text-muted">{lockedNote}</p> : null}
        {!readOnly ? (
          <div className="flex justify-end">
            <Button type="submit" size="sm" loading={busy} disabled={!dirty}>
              {t('settings:action.save')}
            </Button>
          </div>
        ) : null}
      </form>
    </li>
  );
}

export interface EditNumberSeriesProps {
  data: NumberSeriesSettingsView;
  canEdit: boolean;
}

/**
 * T-0903 D4: the numbering templates (prefix and padding, applied to future years) and, per
 * financial year, each series' prefix, padding and start number. The preview recomputes as the
 * user types; a series that already issued numbers this year is read-only.
 */
export function EditNumberSeries({ data, canEdit }: EditNumberSeriesProps) {
  const { t } = useSettingsTranslation();
  const queryClient = useQueryClient();
  const companyKey = useCompanyKey();
  const [yearId, setYearId] = useState<string>(data.years[0]?.financialYear.id ?? '');
  const [flash, setFlash] = useState<{ id: string; phase: 'changed' | 'settled' } | null>(null);

  useEffect(() => {
    if (!data.years.some((y) => y.financialYear.id === yearId)) setYearId(data.years[0]?.financialYear.id ?? '');
  }, [data.years, yearId]);

  useEffect(() => {
    if (!flash || flash.phase !== 'changed') return;
    const frame = requestAnimationFrame(() => setFlash({ id: flash.id, phase: 'settled' }));
    return () => cancelAnimationFrame(frame);
  }, [flash]);

  const year = data.years.find((y) => y.financialYear.id === yearId) ?? data.years[0];
  const previewToken = year?.financialYear.token ?? t('settings:numberSeries.fyPlaceholder');
  const templateByKey = new Map(data.templates.map((tpl) => [tpl.seriesKey, tpl]));

  function landed(view: NumberSeriesSettingsView, id: string) {
    queryClient.setQueryData(settingsKeys.numberSeries(companyKey), view);
    toast({ tone: 'success', title: t('settings:toast.saved') });
    setFlash({ id, phase: 'changed' });
  }

  async function saveTemplate(template: Template, values: RowValues) {
    landed(await putSeriesTemplate(template.seriesKey, { prefix: values.prefix.trim(), padWidth: Number(values.padWidth) }), `t:${template.seriesKey}`);
  }

  async function saveYear(fyId: string, seriesKey: string, values: RowValues) {
    landed(
      await putYearSeries(fyId, seriesKey, { prefix: values.prefix.trim(), padWidth: Number(values.padWidth), startValue: values.startValue }),
      `y:${fyId}:${seriesKey}`,
    );
  }

  const flashOf = (id: string) => (flash?.id === id ? flash.phase : null);

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <SectionCard
        title={t('settings:numberSeries.templates.heading')}
        description={t('settings:numberSeries.templates.description')}
        bodyClassName="p-0"
      >
        <ul className="flex flex-col divide-y divide-border">
          {data.templates.map((template) => (
            <SeriesRow
              key={`${template.seriesKey}:${template.prefix}:${template.padWidth}`}
              seriesKey={template.seriesKey}
              labelKey={template.labelKey}
              initial={{ prefix: template.prefix, padWidth: String(template.padWidth), startValue: '1' }}
              token={previewToken}
              maxLength={template.maxLength}
              withStart={false}
              canEdit={canEdit}
              flash={flashOf(`t:${template.seriesKey}`)}
              gstHint={template.maxLength !== null}
              save={(values) => saveTemplate(template, values)}
            />
          ))}
        </ul>
      </SectionCard>

      {year ? (
        <SectionCard
          title={t('settings:numberSeries.years.heading')}
          description={t('settings:numberSeries.years.description')}
          bodyClassName="p-0"
          actions={
            <div className="w-44 sm:w-56">
              <Select
                aria-label={t('settings:numberSeries.years.pick')}
                options={data.years.map((y) => ({ value: y.financialYear.id, label: t('settings:numberSeries.years.option', { label: y.financialYear.label }) }))}
                value={year.financialYear.id}
                onValueChange={setYearId}
              />
            </div>
          }
        >
          <ul className="flex flex-col divide-y divide-border">
            {year.series.map((row: YearRow) => {
              const template = templateByKey.get(row.seriesKey);
              const closed = year.financialYear.status === 'closed';
              return (
                <SeriesRow
                  key={`${year.financialYear.id}:${row.seriesKey}:${row.prefix}:${row.padWidth}:${row.startValue}`}
                  seriesKey={row.seriesKey}
                  labelKey={template?.labelKey ?? row.seriesKey}
                  initial={{ prefix: row.prefix, padWidth: String(row.padWidth), startValue: row.startValue }}
                  token={year.financialYear.token}
                  maxLength={template?.maxLength ?? null}
                  withStart
                  canEdit={canEdit}
                  lockedNote={closed ? t('settings:numberSeries.closed') : row.editable ? undefined : t('settings:numberSeries.locked')}
                  facts={[
                    { label: t('settings:numberSeries.field.next'), value: row.nextNumber },
                    { label: t('settings:numberSeries.field.last'), value: row.lastNumber ?? t('settings:numberSeries.none') },
                    { label: t('settings:numberSeries.field.issued'), value: row.issuedCount },
                  ]}
                  flash={flashOf(`y:${year.financialYear.id}:${row.seriesKey}`)}
                  gstHint={(template?.maxLength ?? null) !== null}
                  save={(values) => saveYear(year.financialYear.id, row.seriesKey, values)}
                />
              );
            })}
          </ul>
        </SectionCard>
      ) : null}
    </div>
  );
}
