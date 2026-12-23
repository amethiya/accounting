import type { PosMethod } from '@books/shared';
import { useState } from 'react';

import { getUpiCode } from '../../shared/api/pos.js';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { translateApiError, usePosTranslation } from '../../shared/i18n/index.js';
import { compareMoney, formatMoney, isPositiveMoney, normalizeDecimalInput, subMoney, sumMoney } from '../../shared/lib/money.js';
import { Alert, Button, Checkbox, FormField, Input, MoneyField } from '../../shared/ui/index.js';

export interface Payment {
  tenders: { method: PosMethod; amount: string; reference: string | null }[];
  payLater: boolean;
}
const ZERO = '0.00';
const amountOf = (typed: string | undefined): string => normalizeDecimalInput(typed ?? '', 2) ?? ZERO;

/** Takes the money for one bill: cash gives change, card and UPI are exact. The server checks it all again. */
export function PaymentPanel({ total, methods, named, onPay }: { total: string; methods: PosMethod[]; named: boolean; onPay: (payment: Payment) => Promise<unknown> }) {
  const { t } = usePosTranslation();
  const [typed, setTyped] = useState<Partial<Record<PosMethod, string>>>({ cash: total });
  const [references, setReferences] = useState<Partial<Record<PosMethod, string>>>({});
  const [payLater, setPayLater] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const paid = sumMoney(methods.map((m) => amountOf(typed[m])));
  const left = subMoney(total, paid);
  const upi = useDebouncedValue(amountOf(typed.upi), 300);
  const code = useModuleQuery(['pos', 'upi', upi], (signal) => getUpiCode(upi, signal), isPositiveMoney(upi));
  const qr = isPositiveMoney(upi) ? code.data?.code : null;

  /** Typing a card or UPI amount takes it off the cash still asked for. */
  const setAmount = (method: PosMethod, amount: string) =>
    setTyped((prev) => {
      const next = { ...prev, [method]: amount };
      if (method === 'cash') return next;
      const rest = subMoney(total, sumMoney(methods.filter((m) => m !== 'cash').map((m) => amountOf(next[m]))));
      return { ...next, cash: isPositiveMoney(rest) ? rest : '' };
    });

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        onPay({ tenders: methods.filter((m) => isPositiveMoney(amountOf(typed[m]))).map((method) => ({ method, amount: amountOf(typed[method]), reference: references[method]?.trim() || null })), payLater })
          .catch((failure: unknown) => setError(translateApiError(failure)))
          .finally(() => setBusy(false));
      }}
    >
      <p className="flex items-baseline justify-between text-lg font-semibold text-text">
        <span>{t('pos:pay.due')}</span>
        <span className="num">{formatMoney(total)}</span>
      </p>
      {methods.map((m) => (
        <div key={m} className="grid gap-3 sm:grid-cols-2">
          <FormField label={t(`pos:method.${m}`)}>
            <MoneyField value={typed[m] ?? ''} onChange={(v) => setAmount(m, v)} />
          </FormField>
          {m !== 'cash' && isPositiveMoney(amountOf(typed[m])) ? (
            <FormField label={t('pos:field.reference')}>
              <Input maxLength={40} value={references[m] ?? ''} onChange={(e) => setReferences((prev) => ({ ...prev, [m]: e.target.value }))} />
            </FormField>
          ) : null}
        </div>
      ))}
      {qr ? (
        <figure className="flex flex-col items-center gap-1">
          <img src={qr.qr} alt={qr.upiId} className="h-40 w-40" />
          <figcaption className="text-sm text-text-muted">{t('pos:pay.scan')}</figcaption>
        </figure>
      ) : null}
      {named ? <Checkbox checked={payLater} onChange={(e) => setPayLater(e.target.checked)} label={t('pos:pay.later')} /> : null}
      <p className="flex items-baseline justify-between text-lg font-semibold text-text" aria-live="polite">
        <span>{t(compareMoney(left, ZERO) > 0 ? 'pos:pay.left' : 'pos:pay.change')}</span>
        <span className="num">{formatMoney(left.replace('-', ''))}</span>
      </p>
      {error ? <Alert tone="danger" title={error} /> : null}
      <Button type="submit" loading={busy} disabled={compareMoney(left, ZERO) > 0 && !payLater}>
        {t('pos:pay.confirm')}
      </Button>
    </form>
  );
}
