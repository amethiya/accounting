import { PROFIT_FIGURE_KEYS } from '@books/shared';
import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';

import { useAppTranslation } from '../../shared/i18n/index.js';
import { Badge, Checkbox, Label, SegmentedControl } from '../../shared/ui/index.js';
import { DrillLink } from '../../widgets/register-table/index.js';

/** A document number as a drill link (when the user may open the module) plus a "Voided" chip (T-1723 D4/D5). */
export function DocNumberCell({
  to,
  permission,
  number,
  voided,
  extra,
}: {
  to: string;
  permission: string;
  number: string | null;
  voided?: boolean;
  extra?: ReactNode;
}) {
  const { t } = useAppTranslation('reports');
  return (
    <span className="flex flex-wrap items-center gap-2">
      <DrillLink to={to} permission={permission}>
        {number ?? t('registers.noNumber')}
      </DrillLink>
      {voided ? <Badge variant="neutral">{t('registers.voided')}</Badge> : null}
      {extra}
    </span>
  );
}

/** The "Include voided" checkbox of the document registers. */
export function VoidedToggle({ checked, onChange }: { checked: boolean; onChange: (on: boolean) => void }) {
  const { t } = useAppTranslation('reports');
  return (
    <label className="flex h-9 items-center gap-2 text-sm">
      <Checkbox checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {t('registers.filter.includeVoided')}
    </label>
  );
}

/** The sort control of the item and party summaries. */
export function SortControl<T extends string>({ value, options, onChange }: { value: T; options: readonly T[]; onChange: (v: T) => void }) {
  const { t } = useAppTranslation('reports');
  return (
    <div className="flex flex-col gap-1">
      <Label>{t('registers.filter.sort')}</Label>
      <SegmentedControl
        aria-label={t('registers.filter.sort')}
        options={options.map((o) => ({ value: o, label: t(`registers.sort.${o}` as 'registers.sort.name') }))}
        value={value}
        onValueChange={(v) => onChange(v as T)}
      />
    </div>
  );
}

/** The one-line hint above a register table: what voided rows and group headers mean. */
export function RegisterNote({ voided, grouped }: { voided: boolean; grouped: boolean }) {
  const { t } = useAppTranslation('reports');
  const parts = [t('registers.note.totals')];
  if (voided) parts.push(t('registers.note.voided'));
  if (grouped) parts.push(t('registers.note.groups'));
  return <>{parts.join(' ')}</>;
}

/**
 * A party name that opens that party's statement (T-1726 D3) for the register's own range, when the user may open
 * reports (fail closed: plain text otherwise).
 */
export function PartyStatementLink({ partyId, children }: { partyId: string; children: ReactNode }) {
  const [current] = useSearchParams();
  const next = new URLSearchParams({ partyId });
  for (const key of ['dateFrom', 'dateTo'] as const) {
    const value = current.get(key);
    if (value) next.set(key, value);
  }
  return (
    <DrillLink to={`/reports/party-statement?${next.toString()}`} permission="reports.view" allOf={PROFIT_FIGURE_KEYS}>
      {children}
    </DrillLink>
  );
}
