import { TDS_QUARTERS, tdsTaxYearLabel } from '@books/shared';
import type { TdsKind, TdsQuarter } from '@books/shared';

import type { TdsPeriod } from '../../../shared/api/tds.js';
import { useTdsTranslation } from '../../../shared/i18n/index.js';
import { todayIso } from '../../../shared/lib/dates.js';
import { SegmentedControl, Select } from '../../../shared/ui/index.js';
import { tdsYearOptions } from '../model/period.js';

export interface TdsPeriodBarProps {
  period: TdsPeriod;
  onChange: (next: Partial<TdsPeriod>) => void;
  /** The parties page works on a whole year. */
  yearOnly?: boolean;
}

/** The tax year, for the pages that work on a whole year. */
export function TdsYearSelect({ taxYear, onChange }: { taxYear: number; onChange: (taxYear: number) => void }) {
  const { t } = useTdsTranslation();
  return (
    <Select
      aria-label={t('tds:period.year')}
      className="w-40"
      options={tdsYearOptions(todayIso()).map((y) => ({ value: String(y), label: t('tds:period.yearOption', { year: tdsTaxYearLabel(y) }) }))}
      value={String(taxYear)}
      onValueChange={(v) => onChange(Number(v))}
    />
  );
}

/** Which tax (deducted or collected), which tax year, which quarter. */
export function TdsPeriodBar({ period, onChange, yearOnly = false }: TdsPeriodBarProps) {
  const { t } = useTdsTranslation();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <SegmentedControl
        aria-label={t('tds:period.kind')}
        options={[
          { value: 'tds', label: t('tds:kind.tds') },
          { value: 'tcs', label: t('tds:kind.tcs') },
        ]}
        value={period.kind}
        onValueChange={(v) => onChange({ kind: v as TdsKind })}
      />
      <TdsYearSelect taxYear={period.taxYear} onChange={(taxYear) => onChange({ taxYear })} />
      {yearOnly ? null : (
        <SegmentedControl
          aria-label={t('tds:period.quarter')}
          options={TDS_QUARTERS.map((q) => ({ value: q, label: t(`tds:quarter.${q}`) }))}
          value={period.quarter}
          onValueChange={(v) => onChange({ quarter: v as TdsQuarter })}
        />
      )}
    </div>
  );
}
