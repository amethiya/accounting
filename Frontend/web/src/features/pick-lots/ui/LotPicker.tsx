import type { LotPick, StockDirection } from '@books/shared';
import { Barcode } from 'lucide-react';
import { useState } from 'react';

import { LotEditor } from './LotEditor.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { lotsTotal } from '../../../shared/lib/lots.js';
import { compareMoney, normalizeDecimalInput } from '../../../shared/lib/money.js';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, LotList } from '../../../shared/ui/index.js';
import { isMoreThan } from '../model/draft.js';
import { useLotChoices } from '../model/useLotChoices.js';

export interface LotPickerProps {
  /** The line's item; nothing shows until it is picked, or when it is not kept by batch or serial number. */
  item: { id: string; name: string } | null | undefined;
  quantity: string;
  /** Narrows the choice to one store. */
  godownId?: string | undefined;
  direction: StockDirection;
  value: LotPick[];
  onChange: (lots: LotPick[]) => void;
  disabled?: boolean | undefined;
  /** The client, on the review screen. */
  companyId?: string | undefined;
}

/**
 * The batches or serial numbers of one line, on any screen that moves stock. Shows nothing for ordinary items, so a grid
 * can place it under every quantity. Leaving batches out is allowed: the server takes the earliest expiry first.
 */
export function LotPicker({ item, quantity, godownId, direction, value, onChange, disabled, companyId }: LotPickerProps) {
  const { t } = useAppTranslation('common');
  const [open, setOpen] = useState(false);
  const choices = useLotChoices(item?.id, godownId, companyId);
  if (!item || !choices) return value.length > 0 ? <LotList lots={value.map((v) => ({ ...v, expiryOn: v.expiryOn ?? null }))} /> : null;

  const serial = choices.tracking === 'serial';
  const kind = serial ? 'serial' : 'batch';
  const limit = normalizeDecimalInput(quantity, 4) ?? undefined;
  const label = value.length > 0 ? t(`lots.change.${kind}`) : t(`lots.${direction === 'in' ? 'add' : 'choose'}.${kind}`);
  const tooMany = isMoreThan(value, limit);
  const fewer = value.length > 0 && !tooMany && limit !== undefined && compareMoney(lotsTotal(value), limit) === -1;

  return (
    <div className="flex flex-col items-start gap-0.5">
      <LotList serial={serial} lots={value.map((v) => ({ ...v, expiryOn: v.expiryOn ?? null }))} />
      {tooMany ? <span className="text-xs text-danger">{t('lots.problem.tooMany')}</span> : null}
      {fewer ? <span className="text-xs text-warning">{t('lots.fewer')}</span> : null}
      {disabled ? null : (
        <button
          type="button"
          aria-label={`${label}: ${item.name}`}
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1 text-left text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Barcode aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          {label}
        </button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        {/* The dialog sits inside the grid for React, so its keys must not reach the grid's own shortcuts. */}
        <DialogContent className="max-w-xl" onKeyDown={(e) => e.stopPropagation()}>
          <DialogHeader>
            <DialogTitle>{label}</DialogTitle>
            <DialogDescription>{direction === 'out' && !serial ? t('lots.outHint', { item: item.name }) : item.name}</DialogDescription>
          </DialogHeader>
          <LotEditor
            choices={choices}
            direction={direction}
            quantity={quantity}
            value={value}
            onCancel={() => setOpen(false)}
            onDone={(lots) => {
              onChange(lots);
              setOpen(false);
            }}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
