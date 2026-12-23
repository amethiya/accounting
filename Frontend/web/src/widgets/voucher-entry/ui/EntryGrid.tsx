import { Trash2 } from 'lucide-react';

import { AmountInput } from './AmountInput.js';
import { LedgerCombobox } from '../../../entities/ledger/index.js';
import type { LedgerOption } from '../../../entities/ledger/index.js';
import { enumLabel, useAccountingTranslation, useFieldErrorText } from '../../../shared/i18n/index.js';
import { Button, Input, Select } from '../../../shared/ui/index.js';
import { cellId } from '../model/entryForm.js';
import type { AmountColumn, EntryLine } from '../model/entryForm.js';

export interface EntryGridProps {
  baseId: string;
  lines: readonly EntryLine[];
  /** Stable React keys, one per line (from `useFieldArray`). */
  rowKeys: readonly string[];
  /** Field-error tokens by path, e.g. `lines.1.ledger`. */
  errors: Readonly<Record<string, string>>;
  groupNameOf: (groupId: string) => string;
  /** The client whose ledgers to search, for the practice review screen (T-1102 D6); omitted, the acting company's. */
  companyId?: string | undefined;
  disabled: boolean;
  onLedger: (row: number, ledger: LedgerOption | null) => void;
  onAmount: (row: number, column: AmountColumn, value: string) => void;
  onNarration: (row: number, value: string) => void;
  /** Active cost centres; the column shows only when there is one to choose or a line already carries a tag. */
  costCentres: readonly { id: string; name: string }[];
  onCostCentre: (row: number, id: string) => void;
  onFillBalance: (row: number, column: AmountColumn) => void;
  onRemove: (row: number) => void;
}

const COLUMNS =
  'lg:grid-cols-[2rem_minmax(11rem,2.2fr)_9rem_9rem_minmax(8rem,1.6fr)_2rem]';
const COLUMNS_WITH_CENTRE =
  'lg:grid-cols-[2rem_minmax(11rem,2fr)_9rem_9rem_minmax(8rem,1.4fr)_10rem_2rem]';
const NO_CENTRE = 'none';

/**
 * The dense line grid. Four cells per line (ledger, debit, credit, line narration); at phone
 * width each line becomes a small card (ledger on top, debit and credit side by side, then the
 * narration). A new row fades in (opacity only). All keyboard behaviour lives in the parent's
 * single key handler, so this component only renders cells with predictable ids.
 */
export function EntryGrid({
  baseId,
  lines,
  rowKeys,
  errors,
  groupNameOf,
  companyId,
  disabled,
  onLedger,
  onAmount,
  onNarration,
  costCentres,
  onCostCentre,
  onFillBalance,
  onRemove,
}: EntryGridProps) {
  const { t } = useAccountingTranslation();
  const fieldError = useFieldErrorText();
  const debitLabel = enumLabel(t, 'drCr', 'dr');
  const creditLabel = enumLabel(t, 'drCr', 'cr');
  const withCentre = costCentres.length > 0 || lines.some((l) => l.costCentreId !== '');
  const columns = withCentre ? COLUMNS_WITH_CENTRE : COLUMNS;

  return (
    <div role="table" aria-label={t('accounting:entry.grid.label')} className="flex flex-col">
      <div role="row" className={`hidden gap-2 border-b border-border bg-surface-muted px-3 py-2.5 text-xs font-medium uppercase tracking-wide text-text-muted lg:grid ${columns}`}>
        <span role="columnheader" className="text-center">
          {t('accounting:entry.grid.number')}
        </span>
        <span role="columnheader">{t('accounting:entry.grid.ledger')}</span>
        <span role="columnheader" className="text-right">
          {debitLabel}
        </span>
        <span role="columnheader" className="text-right">
          {creditLabel}
        </span>
        <span role="columnheader">{t('accounting:entry.grid.narration')}</span>
        {withCentre ? <span role="columnheader">{t('accounting:entry.grid.costCentre')}</span> : null}
        <span role="columnheader">
          <span className="sr-only">{t('accounting:entry.grid.actions')}</span>
        </span>
      </div>

      {lines.map((line, row) => {
        const ledgerError = fieldError(errors[`lines.${row}.ledger`]);
        const debitError = fieldError(errors[`lines.${row}.debit`]);
        const creditError = fieldError(errors[`lines.${row}.credit`]);
        const narrationError = fieldError(errors[`lines.${row}.narration`]);
        const centreError = fieldError(errors[`lines.${row}.costCentreId`]);
        const lineNumber = row + 1;
        // A tag whose cost centre is no longer active stays visible until someone changes it.
        const tagKnown = line.costCentreId === '' || costCentres.some((c) => c.id === line.costCentreId);
        return (
          <div
            key={rowKeys[row] ?? row}
            role="row"
            data-row={row}
            className={`grid animate-in grid-cols-2 gap-x-2 gap-y-1.5 border-b border-border px-3 py-2 duration-fast fade-in lg:items-start lg:py-1.5 ${columns}`}
          >
            <div className="col-span-2 flex items-center justify-between lg:hidden">
              <span className="text-xs font-medium text-text-muted">{t('accounting:entry.grid.lineN', { n: lineNumber })}</span>
              <RemoveButton disabled={disabled} onClick={() => onRemove(row)} label={t('accounting:entry.grid.removeLine', { n: lineNumber })} />
            </div>
            <span role="cell" className="hidden h-8 items-center justify-center text-xs tabular-nums text-text-subtle lg:flex">
              {lineNumber}
            </span>

            <div role="cell" className="col-span-2 flex flex-col gap-0.5 lg:col-span-1">
              <span className="text-xs text-text-muted lg:sr-only">{t('accounting:entry.grid.ledger')}</span>
              <LedgerCombobox
                id={cellId(baseId, row, 'ledger')}
                value={line.ledger}
                onChange={(ledger) => onLedger(row, ledger)}
                groupNameOf={groupNameOf}
                {...(companyId ? { companyId } : {})}
                inputClassName="h-8 py-1 text-sm"
                autoSelect
                openOnFocus={false}
                disabled={disabled}
                placeholder={t('accounting:entry.grid.ledgerPlaceholder')}
                aria-label={t('accounting:entry.grid.ledgerOf', { n: lineNumber })}
                aria-invalid={ledgerError ? true : undefined}
                aria-describedby={ledgerError ? `${baseId}-r${row}-ledger-err` : undefined}
              />
              {line.ledger?.groupName ? <span className="truncate text-xs text-text-subtle lg:hidden">{line.ledger.groupName}</span> : null}
              {ledgerError ? <CellError id={`${baseId}-r${row}-ledger-err`} text={ledgerError} /> : null}
            </div>

            <div role="cell" className="flex flex-col gap-0.5">
              <span className="text-xs text-text-muted lg:sr-only">{debitLabel}</span>
              <AmountInput
                id={cellId(baseId, row, 'debit')}
                value={line.debit}
                disabled={disabled}
                onValueChange={(value) => onAmount(row, 'debit', value)}
                onFillBalance={() => onFillBalance(row, 'debit')}
                aria-label={t('accounting:entry.grid.debitOf', { n: lineNumber })}
                aria-invalid={debitError ? true : undefined}
                aria-describedby={debitError ? `${baseId}-r${row}-debit-err` : undefined}
              />
              {debitError ? <CellError id={`${baseId}-r${row}-debit-err`} text={debitError} /> : null}
            </div>

            <div role="cell" className="flex flex-col gap-0.5">
              <span className="text-xs text-text-muted lg:sr-only">{creditLabel}</span>
              <AmountInput
                id={cellId(baseId, row, 'credit')}
                value={line.credit}
                disabled={disabled}
                onValueChange={(value) => onAmount(row, 'credit', value)}
                onFillBalance={() => onFillBalance(row, 'credit')}
                aria-label={t('accounting:entry.grid.creditOf', { n: lineNumber })}
                aria-invalid={creditError ? true : undefined}
                aria-describedby={creditError ? `${baseId}-r${row}-credit-err` : undefined}
              />
              {creditError ? <CellError id={`${baseId}-r${row}-credit-err`} text={creditError} /> : null}
            </div>

            <div role="cell" className="col-span-2 flex flex-col gap-0.5 lg:col-span-1">
              <span className="text-xs text-text-muted lg:sr-only">{t('accounting:entry.grid.narration')}</span>
              <Input
                id={cellId(baseId, row, 'narration')}
                value={line.narration}
                maxLength={500}
                disabled={disabled}
                autoComplete="off"
                onChange={(event) => onNarration(row, event.target.value)}
                aria-label={t('accounting:entry.grid.narrationOf', { n: lineNumber })}
                aria-invalid={narrationError ? true : undefined}
                className="h-8 py-1 text-sm"
              />
              {narrationError ? <CellError id={`${baseId}-r${row}-narration-err`} text={narrationError} /> : null}
            </div>

            {withCentre ? (
              <div role="cell" className="col-span-2 flex flex-col gap-0.5 lg:col-span-1">
                <span className="text-xs text-text-muted lg:sr-only">{t('accounting:entry.grid.costCentre')}</span>
                <Select
                  value={line.costCentreId || NO_CENTRE}
                  onValueChange={(v) => onCostCentre(row, v === NO_CENTRE ? '' : v)}
                  disabled={disabled}
                  options={[
                    { value: NO_CENTRE, label: t('accounting:entry.grid.noCostCentre') },
                    ...(tagKnown ? [] : [{ value: line.costCentreId, label: t('accounting:entry.grid.inactiveCostCentre') }]),
                    ...costCentres.map((c) => ({ value: c.id, label: c.name })),
                  ]}
                  aria-label={t('accounting:entry.grid.costCentreOf', { n: lineNumber })}
                  {...(centreError ? { 'aria-invalid': true, 'aria-describedby': `${baseId}-r${row}-centre-err` } : {})}
                  className="h-8 py-1 text-sm"
                />
                {centreError ? <CellError id={`${baseId}-r${row}-centre-err`} text={centreError} /> : null}
              </div>
            ) : null}

            <div role="cell" className="hidden lg:flex lg:h-8 lg:items-center">
              <RemoveButton disabled={disabled} onClick={() => onRemove(row)} label={t('accounting:entry.grid.removeLine', { n: lineNumber })} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function CellError({ id, text }: { id: string; text: string }) {
  return (
    <span id={id} className="text-xs text-danger">
      {text}
    </span>
  );
}

function RemoveButton({ onClick, label, disabled }: { onClick: () => void; label: string; disabled: boolean }) {
  return (
    <Button type="button" variant="ghost" size="sm" className="h-8 w-8 p-0" aria-label={label} disabled={disabled} onClick={onClick} tabIndex={-1}>
      <Trash2 aria-hidden="true" className="h-4 w-4" />
    </Button>
  );
}
