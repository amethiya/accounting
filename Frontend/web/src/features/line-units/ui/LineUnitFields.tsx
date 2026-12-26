import { Gift } from 'lucide-react';

import { useFeatureOn } from '../../../entities/company-settings/index.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { inUnit, offeredFree } from '../../../shared/lib/lineUnits.js';
import type { ItemUnits, LineUnits } from '../../../shared/lib/lineUnits.js';
import { formatQuantity } from '../../../shared/lib/money.js';
import { DecimalField, Select } from '../../../shared/ui/index.js';

export interface LineUnitFieldsProps {
  item: ({ name: string; unit: string } & ItemUnits) | null;
  line: { rate: string; quantity: string } & LineUnits;
  onChange: (patch: Partial<LineUnits & { rate: string }>) => void;
  /** The line's place, for the names a screen reader says. */
  n: number;
  disabled?: boolean | undefined;
  /** A line made from another document keeps that document's unit. */
  unitFixed?: boolean | undefined;
  freeError?: string | null | undefined;
}

const OWN = '__own__';
const CELL = 'h-8 py-1 text-sm';

/**
 * What stands under a line's quantity: its unit, with a choice when the item has a second one, and the goods given free.
 * Without the two company features it is the plain unit, but a line that already uses them always shows it.
 */
export function LineUnitFields({ item, line, onChange, n, disabled, unitFixed, freeError }: LineUnitFieldsProps) {
  const { t } = useAppTranslation('common');
  const unitsOn = useFeatureOn('second_units');
  const freeOn = useFeatureOn('free_quantity');
  if (!item) return null;
  const second = item.second;
  const offer = freeOn ? item.offer : null;
  const choose = second && !unitFixed && (unitsOn || line.unit !== '');
  const unit = line.unit || item.unit;
  const byOffer = offer && !line.freeTyped && line.freeQuantity !== '' && offeredFree({ offer }, line.quantity, line.unitFactor) === line.freeQuantity;

  return (
    <>
      {choose ? (
        <Select
          options={[
            { value: OWN, label: item.unit },
            { value: second.unit, label: second.unit },
          ]}
          value={line.unit || OWN}
          disabled={disabled === true}
          onValueChange={(v) => onChange(inUnit(line, { second, offer }, v === OWN ? '' : v))}
          aria-label={t('lineUnits.unitOf', { n })}
          className={CELL}
        />
      ) : (
        <span className="text-right text-xs text-text-subtle">{unit}</span>
      )}
      {line.unit !== '' ? <span className="text-right text-xs text-text-muted">{t('lineUnits.holds', { unit: line.unit, holds: formatQuantity(line.unitFactor), own: item.unit })}</span> : null}
      {freeOn || line.freeQuantity !== '' ? (
        <label className="flex items-center gap-1">
          <span className="shrink-0 text-xs text-text-muted">{t('lineUnits.free')}</span>
          <DecimalField
            value={line.freeQuantity}
            onChange={(freeQuantity) => onChange({ freeQuantity, freeTyped: true })}
            maxDp={4}
            preview={() => null}
            disabled={disabled === true}
            className={CELL}
            aria-label={t('lineUnits.freeOf', { n })}
            aria-invalid={Boolean(freeError)}
          />
        </label>
      ) : null}
      {byOffer ? (
        <span className="inline-flex items-center gap-1 text-xs text-success">
          <Gift aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          {t('lineUnits.offer', { buy: formatQuantity(offer.buy), free: formatQuantity(offer.free) })}
        </span>
      ) : null}
      {freeError ? <span className="text-xs text-danger">{freeError}</span> : null}
    </>
  );
}
