import { X } from 'lucide-react';

import { useAppTranslation } from '../../../shared/i18n/index.js';
import { Combobox } from '../../../shared/ui/index.js';

export interface LedgerOption {
  id: string;
  name: string;
  groupName: string;
}

export interface LedgerMultiSelectProps {
  ledgers: readonly LedgerOption[];
  selected: readonly string[];
  onChange: (ids: string[]) => void;
  label: string;
  id?: string;
  disabled?: boolean;
}

/** Several ledgers: the chosen ones as removable chips, and one search box that adds another. */
export function LedgerMultiSelect({ ledgers, selected, onChange, label, id, disabled }: LedgerMultiSelectProps) {
  const { t } = useAppTranslation('reports');
  const chosen = ledgers.filter((l) => selected.includes(l.id));
  const rest = ledgers.filter((l) => !selected.includes(l.id));
  return (
    <div className="flex min-w-0 flex-col gap-2">
      {chosen.length > 0 ? (
        <ul aria-label={label} className="flex flex-wrap gap-1.5">
          {chosen.map((ledger) => (
            <li key={ledger.id} className="inline-flex max-w-full items-center gap-1 rounded-full border border-border bg-surface-muted py-0.5 pl-2.5 pr-1 text-sm text-text">
              <span className="truncate">{ledger.name}</span>
              <button
                type="button"
                disabled={disabled}
                aria-label={t('ledgerSelect.remove', { name: ledger.name })}
                onClick={() => onChange(selected.filter((x) => x !== ledger.id))}
                className="rounded-full p-0.5 text-text-muted hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              >
                <X aria-hidden="true" className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <Combobox
        {...(id ? { id } : {})}
        aria-label={label}
        options={rest.map((l) => ({ value: l.id, label: l.name, hint: l.groupName }))}
        value={null}
        onValueChange={(next) => {
          if (next) onChange([...selected, next]);
        }}
        placeholder={t('ledgerSelect.add')}
        emptyText={t('ledgerSelect.empty')}
        disabled={disabled ?? false}
        clearable={false}
        className="w-full sm:w-72"
      />
    </div>
  );
}
