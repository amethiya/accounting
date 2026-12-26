import { SHARE_PORTFOLIOS, SHARE_TRADE_KINDS, shareTradeBody } from '@books/shared';
import type { ShareTradeBody, ShareTradeKind } from '@books/shared';

import { CashBankSelect } from '../../entities/bank-account/index.js';
import { PartySelect } from '../../entities/party/index.js';
import type { PartyOption } from '../../entities/party/index.js';
import { createShareTrade, listScrips } from '../../shared/api/shares.js';
import { useModuleMutation } from '../../shared/hooks/useModuleData.js';
import { useSharesTranslation } from '../../shared/i18n/index.js';
import { blankToNull } from '../../shared/lib/blank-to-null.js';
import { todayIso } from '../../shared/lib/dates.js';
import { Form, toast } from '../../shared/ui/index.js';

const INITIAL = {
  kind: 'buy' as string,
  scripId: '',
  portfolio: 'investment' as string,
  date: todayIso(),
  quantity: '',
  rate: '',
  sellRate: '',
  splitFrom: '',
  splitTo: '',
  amount: '',
  charges: '',
  stt: '',
  tds: '',
  settle: 'broker' as string,
  brokerId: null as PartyOption | null,
  moneyLedgerId: '',
  reference: '',
  note: '',
};
type Values = typeof INITIAL;

const isOneOf =
  (...kinds: ShareTradeKind[]) =>
  (v: Values) =>
    (kinds as string[]).includes(v.kind);
const deal = isOneOf('buy', 'sell', 'intraday');
const paid = isOneOf('buy', 'sell', 'intraday', 'dividend');

/** One form for everything that happens to a holding; the questions follow what is picked first. */
export function TradeForm({ onDone }: { onDone: () => void }) {
  const { t } = useSharesTranslation();
  const save = useModuleMutation(createShareTrade);
  return (
    <Form<Values, ShareTradeBody>
      schema={shareTradeBody}
      initialValues={{ ...INITIAL, date: todayIso() }}
      // A same-day trade is always trading stock. Dividends usually go straight to the bank.
      derive={(patch) => ({
        ...patch,
        ...(patch.kind === 'intraday' ? { portfolio: 'trading' } : {}),
        ...(patch.kind === 'dividend' ? { settle: 'bank', brokerId: null } : {}),
        ...(patch.settle === 'broker' ? { moneyLedgerId: '' } : patch.settle === 'bank' ? { brokerId: null } : {}),
      })}
      toBody={({ settle: _settle, brokerId, splitFrom, splitTo, ...v }) => ({
        ...blankToNull(v),
        // Shown only where money moves; the other kinds do not take them.
        brokerId: brokerId?.id ?? null,
        splitFrom: splitFrom === '' ? null : Number(splitFrom),
        splitTo: splitTo === '' ? null : Number(splitTo),
      })}
      onCancel={onDone}
      onSubmit={async (body) => {
        await save.mutateAsync(body);
        toast({ tone: 'success', title: t('common:record.saved') });
        onDone();
      }}
      fields={[
        { name: 'kind', label: t('shares:field.what'), type: 'select', required: true, hint: (v) => (v.kind === 'opening' || v.kind === 'bonus' || v.kind === 'split' ? t(`shares:hint.${v.kind}`) : undefined), options: SHARE_TRADE_KINDS.map((v) => ({ value: v, label: t(`shares:trade.${v}`) })) },
        {
          name: 'scripId',
          label: t('shares:field.scrip'),
          type: 'combobox',
          required: true,
          placeholder: t('shares:scrip.pick'),
          emptyText: t('shares:trades.noScrip'),
          searchOptions: async (search, _values, signal) => (await listScrips({ search: search || undefined, pageSize: 30 }, signal)).data.map((s) => ({ value: s.id, label: s.name, hint: s.symbol ?? undefined })),
        },
        { name: 'date', label: t('shares:field.date'), type: 'date', required: true },
        { name: 'portfolio', label: t('shares:field.portfolio'), type: 'select', required: true, disabled: (v) => v.kind === 'intraday', options: SHARE_PORTFOLIOS.map((v) => ({ value: v, label: t(`shares:portfolio.${v}`) })) },
        { name: 'quantity', label: t('shares:field.quantity'), type: 'quantity', required: true, show: isOneOf('opening', 'buy', 'sell', 'intraday', 'bonus') },
        { name: 'rate', label: t('shares:field.rate'), type: 'rate', required: true, show: isOneOf('buy', 'sell') },
        { name: 'rate', id: 'open-rate', label: t('shares:field.costRate'), type: 'rate', required: true, hint: t('shares:hint.costRate'), show: isOneOf('opening') },
        { name: 'rate', id: 'day-rate', label: t('shares:field.buyRate'), type: 'rate', required: true, show: isOneOf('intraday') },
        { name: 'sellRate', label: t('shares:field.sellRate'), type: 'rate', required: true, show: isOneOf('intraday') },
        { name: 'splitFrom', label: t('shares:field.splitFrom'), type: 'number', required: true, show: isOneOf('split') },
        { name: 'splitTo', label: t('shares:field.splitTo'), type: 'number', required: true, hint: t('shares:hint.priceClear'), show: isOneOf('split') },
        { name: 'amount', label: t('shares:field.dividend'), type: 'money', required: true, show: isOneOf('dividend') },
        { name: 'tds', label: t('shares:field.tds'), type: 'money', show: isOneOf('dividend') },
        { name: 'charges', label: t('shares:field.charges'), type: 'money', hint: t('shares:hint.charges'), show: deal },
        { name: 'stt', label: t('shares:field.stt'), type: 'money', hint: t('shares:hint.stt'), show: deal },
        { name: 'settle', label: t('shares:field.settle'), type: 'segmented', show: paid, options: (['broker', 'bank'] as const).map((v) => ({ value: v, label: t(`shares:settle.${v}`) })) },
        { name: 'brokerId', label: t('shares:field.broker'), type: 'custom', required: true, show: (v) => paid(v) && v.settle === 'broker', render: ({ value, onChange }) => <PartySelect value={value as PartyOption | null} onChange={onChange} /> },
        { name: 'moneyLedgerId', label: t('shares:field.money'), type: 'custom', required: true, show: (v) => paid(v) && v.settle === 'bank', render: ({ value, onChange }) => <CashBankSelect value={value as string} onChange={onChange} /> },
        { name: 'reference', label: t('shares:field.reference'), type: 'text', validation: { maxLength: 60 } },
        { name: 'note', label: t('shares:field.note'), type: 'text', validation: { maxLength: 300 } },
      ]}
    />
  );
}
