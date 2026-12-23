import type { LotChoices, LotPick, StockDirection } from '@books/shared';
import { useState } from 'react';

import { useAppTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { lotsTotal } from '../../../shared/lib/lots.js';
import { formatQuantity, normalizeDecimalInput } from '../../../shared/lib/money.js';
import { Button, Checkbox, FormField, Input, LineEditor, QuantityField, StatusChip, Textarea } from '../../../shared/ui/index.js';
import { lotsFromRows, newLotRow, rowsFromLots, splitSerials } from '../model/draft.js';
import type { LotProblem, LotRow } from '../model/draft.js';

export interface LotEditorProps {
  choices: LotChoices;
  /** `out` picks from what is in stock; `in` names what arrives. */
  direction: StockDirection;
  /** The line's quantity: the batches may add up to less, never to more. */
  quantity: string;
  value: LotPick[];
  onDone: (lots: LotPick[]) => void;
  onCancel: () => void;
}

type Choice = LotChoices['lots'][number];
const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();
/** Long lists of serial numbers are searched, not scrolled. */
const SHOWN = 100;

function Expiry({ lot }: { lot: Choice }) {
  const { t } = useAppTranslation('common');
  if (!lot.expiryOn) return null;
  return lot.expired ? <StatusChip tone="danger">{t('lots.expired', { date: formatDate(lot.expiryOn) })}</StatusChip> : <span className="text-xs text-text-muted">{t('lots.expires', { date: formatDate(lot.expiryOn) })}</span>;
}

/** Batches in stock with a box beside each: how much to take from it. */
function TakeBatches({ lots, rows, onChange }: { lots: Choice[]; rows: LotRow[]; onChange: (rows: LotRow[]) => void }) {
  const { t } = useAppTranslation('common');
  const quantityOf = (code: string) => rows.find((r) => same(r.code, code))?.quantity ?? '';
  const set = (code: string, quantity: string) => onChange([...rows.filter((r) => !same(r.code, code)), ...(quantity.trim() ? [{ code, expiryOn: '', quantity }] : [])]);
  return (
    <ul className="flex flex-col divide-y divide-border">
      {lots.map((lot) => (
        <li key={lot.code} className="flex items-center justify-between gap-3 py-2">
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="break-words text-sm font-medium text-text">{lot.code}</span>
            <span className="text-xs text-text-muted">{t('lots.left', { quantity: formatQuantity(lot.quantity) })}</span>
            <Expiry lot={lot} />
          </span>
          <span className="w-28 shrink-0">
            <QuantityField aria-label={t('lots.quantityOf', { code: lot.code })} value={quantityOf(lot.code)} onChange={(q) => set(lot.code, q)} />
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Serial numbers in stock to tick, and a box a scanner can type into. */
function TakeSerials({ lots, rows, onChange }: { lots: Choice[]; rows: LotRow[]; onChange: (rows: LotRow[]) => void }) {
  const { t } = useAppTranslation('common');
  const [text, setText] = useState('');
  const [missing, setMissing] = useState(false);
  const has = (code: string) => rows.some((r) => same(r.code, code));
  const toggle = (code: string, on: boolean) => onChange(on ? [...rows.filter((r) => !same(r.code, code)), { code, expiryOn: '', quantity: '1' }] : rows.filter((r) => !same(r.code, code)));
  const found = lots.filter((l) => l.code.toLowerCase().includes(text.trim().toLowerCase()));
  const enter = () => {
    if (!text.trim()) return;
    const hit = lots.find((l) => same(l.code, text.trim())) ?? (found.length === 1 ? found[0] : undefined);
    setMissing(!hit);
    if (!hit) return;
    toggle(hit.code, true);
    setText('');
  };
  return (
    <div className="flex flex-col gap-3">
      <FormField label={t('lots.scan')} {...(missing ? { error: t('lots.notInStock') } : {})}>
        <Input
          autoFocus
          autoComplete="off"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setMissing(false);
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            enter();
          }}
        />
      </FormField>
      <ul className="flex flex-col">
        {found.slice(0, SHOWN).map((lot) => (
          <li key={lot.code} className="flex items-center justify-between gap-3 border-b border-border py-1">
            <Checkbox label={lot.code} checked={has(lot.code)} onChange={(e) => toggle(lot.code, e.target.checked)} />
            <Expiry lot={lot} />
          </li>
        ))}
      </ul>
      {found.length > SHOWN ? <p className="text-xs text-text-muted">{t('lots.typeToFind', { count: found.length - SHOWN })}</p> : null}
    </div>
  );
}

/** Batches arriving, one row each. A batch we already know brings its expiry date along. */
function NameBatches({ choices, rows, onChange, quantity }: { choices: LotChoices; rows: LotRow[]; onChange: (rows: LotRow[]) => void; quantity: string }) {
  const { t } = useAppTranslation('common');
  const known = (code: string) => choices.lots.find((l) => same(l.code, code.trim()))?.expiryOn;
  return (
    <LineEditor<LotRow>
      title={t('lots.batches')}
      path="lots"
      errorOf={() => undefined}
      rows={rows.length > 0 ? rows : [newLotRow(normalizeDecimalInput(quantity, 4) ?? '')]}
      onChange={onChange}
      newRow={() => newLotRow()}
      columns={[
        {
          key: 'code',
          label: t('lots.batchNumber'),
          render: (r, change, label) => (
            <Input
              aria-label={label}
              autoComplete="off"
              maxLength={60}
              value={r.code}
              onChange={(e) => {
                const expiryOn = known(e.target.value);
                change({ code: e.target.value, ...(expiryOn ? { expiryOn } : {}) });
              }}
            />
          ),
        },
        ...(choices.tracksExpiry
          ? [{ key: 'expiryOn', label: t('lots.expiryDate'), width: 'md:w-40', render: (r: LotRow, change: (p: Partial<LotRow>) => void, label: string) => <Input type="date" aria-label={label} value={r.expiryOn} onChange={(e) => change({ expiryOn: e.target.value })} /> }]
          : []),
        { key: 'quantity', label: t('record.quantity'), width: 'md:w-28', render: (r, change, label) => <QuantityField aria-label={label} value={r.quantity} onChange={(q) => change({ quantity: q })} /> },
      ]}
    />
  );
}

/** Serial numbers arriving: typed, pasted or scanned one below the other. */
function NameSerials({ choices, rows, onChange }: { choices: LotChoices; rows: LotRow[]; onChange: (rows: LotRow[]) => void }) {
  const { t } = useAppTranslation('common');
  const [text, setText] = useState(rows.map((r) => r.code).join('\n'));
  const [expiryOn, setExpiryOn] = useState(rows[0]?.expiryOn ?? '');
  const apply = (nextText: string, nextExpiry: string) => {
    setText(nextText);
    setExpiryOn(nextExpiry);
    onChange(splitSerials(nextText).map((code) => ({ code, expiryOn: nextExpiry, quantity: '1' })));
  };
  return (
    <div className="flex flex-col gap-3">
      <FormField label={t('lots.serials')} hint={t('lots.serialsHint')}>
        <Textarea autoFocus rows={8} value={text} onChange={(e) => apply(e.target.value, expiryOn)} />
      </FormField>
      {choices.tracksExpiry ? (
        <FormField label={t('lots.expiryDate')} required>
          <Input type="date" value={expiryOn} onChange={(e) => apply(text, e.target.value)} />
        </FormField>
      ) : null}
    </div>
  );
}

/** Choosing or naming the batches or serial numbers of one quantity of one item. */
export function LotEditor({ choices, direction, quantity, value, onDone, onCancel }: LotEditorProps) {
  const { t } = useAppTranslation(['common', 'errors']);
  const serial = choices.tracking === 'serial';
  const [rows, setRows] = useState<LotRow[]>(() => rowsFromLots(value));
  const [problem, setProblem] = useState<LotProblem | null>(null);
  const change = (next: LotRow[]) => {
    setRows(next);
    setProblem(null);
  };
  // A batch chosen on a saved line can be used up by now; it stays in the list so it can be taken off again.
  const gone = value.filter((v) => !choices.lots.some((l) => same(l.code, v.code))).map((v): Choice => ({ code: v.code, expiryOn: v.expiryOn ?? null, quantity: '0', expired: false }));
  const inStock = [...gone, ...choices.lots.filter((l) => direction === 'in' || Number(l.quantity) > 0)];
  const limit = normalizeDecimalInput(quantity, 4) ?? undefined;
  const chosen = lotsTotal(rows.map((r) => ({ quantity: normalizeDecimalInput(r.quantity, 4) ?? '0' })));

  const done = () => {
    const result = lotsFromRows(rows, { tracksExpiry: choices.tracksExpiry && direction === 'in', limit });
    setProblem(result.problem);
    if (!result.problem) onDone(result.lots);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="max-h-[55vh] overflow-y-auto pr-1">
        {direction === 'in' ? (
          serial ? (
            <NameSerials choices={choices} rows={rows} onChange={change} />
          ) : (
            <NameBatches choices={choices} rows={rows} onChange={change} quantity={quantity} />
          )
        ) : inStock.length === 0 ? (
          <p className="text-sm text-text-muted">{t('common:lots.nothingInStock')}</p>
        ) : serial ? (
          <TakeSerials lots={inStock} rows={rows} onChange={change} />
        ) : (
          <TakeBatches lots={inStock} rows={rows} onChange={change} />
        )}
      </div>
      <p className="text-sm text-text-muted" aria-live="polite">
        {t('common:lots.chosen', { chosen: formatQuantity(chosen), total: formatQuantity(limit ?? '0') })}
      </p>
      {problem ? <p role="alert" className="text-sm text-danger">{t(`common:lots.problem.${problem}`)}</p> : null}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="secondary" onClick={onCancel}>
          {t('common:actions.cancel')}
        </Button>
        <Button type="button" onClick={done}>
          {t('common:lots.done')}
        </Button>
      </div>
    </div>
  );
}
