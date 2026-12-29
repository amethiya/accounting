import type { LotPick, PosCounter, PosItem, PosQuoteBody, PosSaleDetail } from '@books/shared';
import { shiftOpenBody } from '@books/shared';
import { Minus, Plus, X } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

import { PaymentPanel } from './PaymentPanel.js';
import { Receipt } from './Receipt.js';
import { PartySelect } from '../../entities/party/index.js';
import type { PartyOption } from '../../entities/party/index.js';
import { LotPicker } from '../../features/pick-lots/index.js';
import { getCounter, listPosItems, makePosSale, openShift, quoteSale } from '../../shared/api/pos.js';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { translateApiError, usePosTranslation } from '../../shared/i18n/index.js';
import { newIdempotencyKey } from '../../shared/lib/idempotency.js';
import { lotsBody } from '../../shared/lib/lots.js';
import { compareMoney, formatMoney, isPositiveMoney, normalizeDecimalInput } from '../../shared/lib/money.js';
import { Alert, ApiErrorState, Button, CardSkeleton, Drawer, EmptyState, Form, FormField, Input, QuantityField, RateField, SectionCard } from '../../shared/ui/index.js';

interface CartRow {
  item: PosItem;
  quantity: string;
  rate: string;
  discount: string;
  lots: LotPick[];
}
const EXTRAS = ['discount', 'tax', 'roundOff'] as const;
const step = (quantity: string, by: number): string => String(Number((Number(quantity) + by).toFixed(4)));

/** The cart as the server takes it, or null while something in it is still being typed. */
function cartBody(rows: CartRow[], customer: PartyOption | null): PosQuoteBody | null {
  const lines: PosQuoteBody['lines'] = [];
  for (const r of rows) {
    const quantity = normalizeDecimalInput(r.quantity, 4);
    const rate = normalizeDecimalInput(r.rate, 2);
    if (!quantity || !isPositiveMoney(quantity) || rate === null) return null;
    lines.push({ itemId: r.item.id, quantity, rate, discountPercent: r.discount ? normalizeDecimalInput(r.discount, 4) : null, ...lotsBody(r.lots) });
  }
  return lines.length > 0 ? { customerId: customer?.id ?? null, lines } : null;
}

function StartShift() {
  const { t } = usePosTranslation();
  const open = useModuleMutation(openShift);
  return (
    <SectionCard title={t('pos:counter.start')} description={t('pos:counter.startBody')}>
      <Form schema={shiftOpenBody} initialValues={{ openingCash: '' }} toBody={(v) => ({ openingCash: v.openingCash || null })} submitLabel={t('pos:counter.start')} onSubmit={(body) => open.mutateAsync(body)} fields={[{ name: 'openingCash', label: t('pos:counter.openingCash'), type: 'money' }]} />
    </SectionCard>
  );
}

/** Items to tap, and a box a barcode scanner can type into: Enter adds the exact code, or the only match. */
function ItemFinder({ onAdd }: { onAdd: (item: PosItem, quantity: string) => void }) {
  const { t } = usePosTranslation();
  const [text, setText] = useState('');
  const [missing, setMissing] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  const search = useDebouncedValue(text.trim(), 220);
  const query = useModuleQuery(['pos', 'items', search], (signal) => listPosItems(search, signal));
  const add = (item: PosItem, quantity = '1') => {
    onAdd(item, quantity);
    setText('');
    setMissing(false);
    box.current?.focus();
  };
  const enter = async () => {
    if (!text.trim()) return;
    // The scanner is faster than the list on screen, so ask for exactly what was typed.
    const { items, exact, quantity } = await listPosItems(text.trim());
    const hit = items.find((i) => i.id === exact) ?? (items.length === 1 ? items[0] : undefined);
    if (hit) add(hit, hit.id === exact ? quantity : undefined);
    else setMissing(items.length === 0);
  };
  return (
    <div className="flex flex-col gap-3">
      <FormField label={t('pos:counter.search')} {...(missing ? { error: t('pos:counter.noItems') } : {})}>
        <Input
          ref={box}
          autoFocus
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setMissing(false);
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            void enter();
          }}
        />
      </FormField>
      {query.isError ? <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('pos:tab.counter')} /> : null}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
        {(query.data?.items ?? []).map((i) => (
          <button
            key={i.id}
            type="button"
            onClick={() => add(i)}
            className="flex min-h-20 flex-col justify-between rounded-lg border border-border bg-surface p-3 text-left hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
          >
            <span className="text-sm font-medium text-text">{i.name}</span>
            <span className="num text-sm text-text-muted">{formatMoney(i.rate)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function Till({ counter }: { counter: PosCounter }) {
  const { t } = usePosTranslation();
  const [rows, setRows] = useState<CartRow[]>([]);
  const [customer, setCustomer] = useState<PartyOption | null>(null);
  const [clientRef, setClientRef] = useState(newIdempotencyKey);
  const [paying, setPaying] = useState(false);
  const [done, setDone] = useState<PosSaleDetail | null>(null);
  const sell = useModuleMutation(makePosSale);

  const body = useMemo(() => cartBody(rows, customer), [rows, customer]);
  const now = JSON.stringify(body);
  const settled = useDebouncedValue(now, 250);
  const quote = useModuleQuery(['pos', 'quote', settled], () => quoteSale(JSON.parse(settled) as PosQuoteBody), settled !== 'null');
  const current = settled === now && !quote.isPlaceholderData && !quote.isError ? quote.data : undefined;
  const change = (at: number, next: Partial<CartRow>) => setRows((prev) => prev.map((r, i) => (i === at ? { ...r, ...next } : r)));
  const drop = (at: number) => setRows((prev) => prev.filter((_, i) => i !== at));
  const add = (item: PosItem, quantity: string) =>
    setRows((prev) => {
      const at = prev.findIndex((r) => r.item.id === item.id);
      return at < 0 ? [...prev, { item, quantity, rate: item.rate, discount: '', lots: [] }] : prev.map((r, i) => (i === at ? { ...r, quantity: step(r.quantity, Number(quantity)) } : r));
    });
  const reset = () => {
    setRows([]);
    setCustomer(null);
    setClientRef(newIdempotencyKey());
  };

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[3fr_2fr]">
      <SectionCard
        title={t('pos:tab.counter')}
        description={t(counter.pricesIncludeTax ? 'pos:counter.inclusive' : 'pos:counter.exclusive')}
        actions={
          counter.shift ? (
            <Link className="text-sm text-primary hover:underline" to={`/pos/shifts/${counter.shift.id}`}>
              {t('pos:counter.shift', { code: counter.shift.code })}
            </Link>
          ) : null
        }
      >
        <ItemFinder onAdd={add} />
      </SectionCard>
      <SectionCard
        title={t('pos:counter.cart')}
        actions={
          rows.length > 0 ? (
            <Button variant="ghost" size="sm" onClick={reset}>
              {t('pos:counter.clear')}
            </Button>
          ) : null
        }
      >
        <div className="flex flex-col gap-4">
          <FormField label={t('pos:counter.walkIn')}>
            <PartySelect type="customer" value={customer} onChange={setCustomer} />
          </FormField>
          {rows.length === 0 ? <EmptyState title={t('pos:counter.empty')} /> : null}
          <ul className="flex flex-col divide-y divide-border">
            {rows.map((r, i) => (
              <li key={r.item.id} className="flex flex-col gap-2 py-3" aria-label={r.item.name}>
                <div className="flex items-start justify-between gap-2">
                  <span className="text-sm font-medium text-text">{r.item.name}</span>
                  <span className="flex items-center gap-2">
                    <span className="num text-sm text-text">{current?.lines[i] ? formatMoney(current.lines[i].total) : '…'}</span>
                    <Button type="button" size="icon" variant="ghost" aria-label={t('common:record.removeRow')} onClick={() => drop(i)}>
                      <X aria-hidden="true" className="h-4 w-4" />
                    </Button>
                  </span>
                </div>
                <div className="flex flex-wrap items-start gap-2">
                  <Button type="button" size="icon" variant="secondary" aria-label={t('pos:counter.less')} onClick={() => (Number(r.quantity) > 1 ? change(i, { quantity: step(r.quantity, -1) }) : drop(i))}>
                    <Minus aria-hidden="true" className="h-4 w-4" />
                  </Button>
                  <div className="w-20">
                    <QuantityField aria-label={t('common:record.quantity')} value={r.quantity} onChange={(quantity) => change(i, { quantity })} />
                  </div>
                  <Button type="button" size="icon" variant="secondary" aria-label={t('pos:counter.more')} onClick={() => change(i, { quantity: step(r.quantity, 1) })}>
                    <Plus aria-hidden="true" className="h-4 w-4" />
                  </Button>
                  <div className="w-28">
                    <RateField aria-label={t('pos:field.price')} value={r.rate} onChange={(rate) => change(i, { rate })} />
                  </div>
                  <div className="w-24">
                    <QuantityField aria-label={t('pos:field.discount')} placeholder={t('pos:field.discount')} value={r.discount} onChange={(discount) => change(i, { discount })} />
                  </div>
                </div>
                <LotPicker item={r.item.tracking === 'none' ? null : r.item} quantity={r.quantity} direction="out" value={r.lots} onChange={(lots) => change(i, { lots })} />
              </li>
            ))}
          </ul>
          {counter.maxDiscountPercent ? <p className="text-sm text-text-muted">{t('pos:counter.limit', { percent: counter.maxDiscountPercent })}</p> : null}
          {quote.isError && settled === now ? <Alert tone="danger" title={translateApiError(quote.error)} /> : null}
          {current ? (
            <dl className="flex flex-col gap-1 border-t border-border pt-3 text-sm text-text">
              {EXTRAS.filter((key) => compareMoney(current[key], '0') !== 0).map((key) => (
                <div key={key} className="flex justify-between gap-4">
                  <dt>{t(`pos:counter.${key}`)}</dt>
                  <dd className="num">{formatMoney(current[key])}</dd>
                </div>
              ))}
              <div className="flex justify-between gap-4 text-lg font-semibold">
                <dt>{t('pos:field.total')}</dt>
                <dd className="num">{formatMoney(current.total)}</dd>
              </div>
            </dl>
          ) : null}
          <Button disabled={!current} onClick={() => setPaying(true)}>
            {t('pos:counter.pay')}
          </Button>
        </div>
      </SectionCard>
      <Drawer open={paying} onOpenChange={setPaying} title={t('pos:counter.pay')}>
        {current && body ? (
          <PaymentPanel
            key={current.total}
            total={current.total}
            methods={counter.methods}
            named={customer !== null}
            onPay={async (payment) => {
              const sale = await sell.mutateAsync({ ...body, ...payment, total: current.total, clientRef });
              setPaying(false);
              setDone(sale);
              reset();
            }}
          />
        ) : null}
      </Drawer>
      <Drawer open={done !== null} onOpenChange={(open) => (open ? undefined : setDone(null))} title={t('pos:pay.done')}>
        {done ? (
          <div className="flex flex-col gap-4">
            {isPositiveMoney(done.change) ? <Alert tone="info" title={`${t('pos:pay.change')}: ${formatMoney(done.change)}`} /> : null}
            <Button onClick={() => setDone(null)}>
              {t('pos:pay.next')}
            </Button>
            <Receipt sale={done} />
          </div>
        ) : null}
      </Drawer>
    </div>
  );
}

/** `/pos/counter`: bill customers one after another. */
export function CounterPage() {
  const { t } = usePosTranslation();
  const query = useModuleQuery(['pos', 'counter'], getCounter);
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('pos:tab.counter')} />;
  const counter = query.data;
  if (!counter) return <CardSkeleton className="h-64" />;
  if (!counter.ready) return <EmptyState title={t('pos:counter.notReady')} description={t('pos:counter.notReadyBody')} />;
  return counter.shift ? <Till counter={counter} /> : <StartShift />;
}
