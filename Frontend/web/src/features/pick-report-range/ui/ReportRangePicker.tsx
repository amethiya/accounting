import { useEffect, useId, useState } from 'react';

import { useAccountingTranslation } from '../../../shared/i18n/index.js';
import { isIsoDate } from '../../../shared/lib/dates.js';
import { Button, Input, Label } from '../../../shared/ui/index.js';
import { RANGE_PRESETS, matchPreset, presetRange } from '../model/presets.js';
import type { DateRange } from '../model/presets.js';

export interface ReportRangePickerProps {
  range: DateRange;
  onChange: (range: DateRange) => void;
  today: string;
  /** The company's financial-year start month (1-12). */
  startMonth: number;
  /** Hide "from" and show one "as of" date (ledger balances). */
  single?: boolean | undefined;
  /** The longest range the report accepts, in days (inclusive). A longer typed range is not applied and `tooLongMessage` shows. */
  maxDays?: number | undefined;
  /** Already translated; shown under the dates while the typed range is longer than `maxDays`. */
  tooLongMessage?: string | undefined;
  /** Already translated; a server-side range problem (e.g. across two financial years) shown under the dates. */
  error?: string | undefined;
}

function spanDays(from: string, to: string): number {
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  return Math.round((Date.UTC(ty ?? 0, (tm ?? 1) - 1, td ?? 1) - Date.UTC(fy ?? 0, (fm ?? 1) - 1, fd ?? 1)) / 86_400_000) + 1;
}

/**
 * From / to dates plus the presets (Today, This month, Last month, This FY, Last FY). Every
 * preset stays inside one financial year, so none of them can trigger the single-year rule of
 * the trial balance. A typed date applies when both fields hold a real date.
 */
export function ReportRangePicker({ range, onChange, today, startMonth, single, maxDays, tooLongMessage, error }: ReportRangePickerProps) {
  const { t } = useAccountingTranslation();
  const fromId = useId();
  const toId = useId();
  const [from, setFrom] = useState(range.dateFrom);
  const [to, setTo] = useState(range.dateTo);
  const active = matchPreset(range, today, startMonth);

  useEffect(() => {
    setFrom(range.dateFrom);
    setTo(range.dateTo);
  }, [range.dateFrom, range.dateTo]);

  const [tooLong, setTooLong] = useState(false);

  function apply(nextFrom: string, nextTo: string) {
    if (isIsoDate(nextFrom) && isIsoDate(nextTo) && (nextFrom !== range.dateFrom || nextTo !== range.dateTo)) {
      if (maxDays !== undefined && nextFrom <= nextTo && spanDays(nextFrom, nextTo) > maxDays) {
        setTooLong(true);
        return;
      }
      setTooLong(false);
      onChange({ dateFrom: nextFrom, dateTo: nextTo });
    }
  }

  return (
    <div className="flex flex-col gap-2 md:flex-row md:flex-wrap md:items-end">
      <div className="flex flex-wrap items-end gap-2">
        {single ? null : (
          <div className="flex flex-col gap-1">
            <Label htmlFor={fromId}>{t('accounting:range.from')}</Label>
            <Input
              id={fromId}
              type="date"
              value={from}
              max={to || undefined}
              className="h-9 w-40 text-sm"
              onChange={(e) => {
                setFrom(e.target.value);
                apply(e.target.value, to);
              }}
            />
          </div>
        )}
        <div className="flex flex-col gap-1">
          <Label htmlFor={toId}>{single ? t('accounting:range.asOf') : t('accounting:range.to')}</Label>
          <Input
            id={toId}
            type="date"
            value={to}
            min={single ? undefined : from || undefined}
            className="h-9 w-40 text-sm"
            onChange={(e) => {
              setTo(e.target.value);
              apply(single ? e.target.value : from, e.target.value);
            }}
          />
        </div>
      </div>
      {single ? null : (
        <div role="group" aria-label={t('accounting:range.presets')} className="flex flex-wrap gap-1">
          {RANGE_PRESETS.map((preset) => (
            <Button
              key={preset}
              type="button"
              size="sm"
              variant={active === preset ? 'primary' : 'outline'}
              aria-pressed={active === preset}
              onClick={() => {
                setTooLong(false);
                onChange(presetRange(preset, today, startMonth));
              }}
            >
              {t(`accounting:range.preset.${preset}`)}
            </Button>
          ))}
        </div>
      )}
      {error ? (
        <p role="alert" className="text-sm text-danger" data-testid="range-error">
          {error}
        </p>
      ) : null}
      {tooLong && tooLongMessage ? (
        <p role="alert" className="text-sm text-danger">
          {tooLongMessage}
        </p>
      ) : null}
    </div>
  );
}
