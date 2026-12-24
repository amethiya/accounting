import type { BillingInvoiceView, SubscriptionDetail, SubscriptionState, UsageMeter } from '@books/shared';
import type { ReactNode } from 'react';

import { BILL_TONE, billStatus, STATE_TONE, usePlanText } from './planText.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { DescriptionList, EmptyState, StatusChip } from '../../shared/ui/index.js';

export function StateChip({ state }: { state: SubscriptionState }) {
  const { t } = useAppTranslation('plans');
  return <StatusChip tone={STATE_TONE[state]}>{t(`states.${state}`)}</StatusChip>;
}

export function BillStatusChip({ bill }: { bill: BillingInvoiceView }) {
  const { t } = useAppTranslation('plans');
  const status = billStatus(bill);
  return <StatusChip tone={BILL_TONE[status]}>{t(`bills.statuses.${status}`)}</StatusChip>;
}

const BAR: Record<UsageMeter['level'], string> = { ok: 'bg-primary', warning: 'bg-warning', reached: 'bg-danger' };

/** One line per limit: what is used, out of how much, with a bar when there is a limit. */
export function UsageList({ usage }: { usage: UsageMeter[] }) {
  const { t } = useAppTranslation('plans');
  const text = usePlanText();
  return (
    <ul className="flex flex-col gap-4">
      {usage.map((meter) => (
        <li key={meter.key} className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
            <span className="font-medium text-text">{text.limit(meter.key)}</span>
            <span className="tabular-nums text-text-muted">
              {meter.limit === null ? t('detail.usageOpen', { used: meter.used }) : t('detail.usageOf', { used: meter.used, limit: meter.limit })}
              {meter.level === 'ok' ? null : <span className="ml-2 font-medium text-text">{t(meter.level === 'reached' ? 'detail.atLimit' : 'detail.nearLimit')}</span>}
            </span>
          </div>
          {meter.limit === null ? null : (
            <div className="h-2 overflow-hidden rounded-full bg-surface-muted" aria-hidden="true">
              <div className={`h-full rounded-full ${BAR[meter.level]}`} style={{ width: `${meter.limit === 0 ? 100 : Math.min(100, (meter.used / meter.limit) * 100)}%` }} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

/** The facts of a subscription: price-independent, so it reads the same for the seller and the customer. */
export function SubscriptionFacts({ subscription }: { subscription: SubscriptionDetail }) {
  const { t } = useAppTranslation('plans');
  const s = subscription;
  const items = [{ label: t('detail.planTitle'), value: `${s.plan.name} (${t(`cycles.${s.plan.billingCycle}`)})` }];
  if (s.nextPlan) items.push({ label: t('detail.next'), value: t('detail.nextFrom', { plan: s.nextPlan.name }) });
  if (s.trialEndsAt) items.push({ label: t('detail.trialUntil'), value: formatDate(s.trialEndsAt) });
  if (s.currentPeriodStart && s.currentPeriodEnd) {
    items.push({ label: t('detail.period'), value: t('detail.periodRange', { from: formatDate(s.currentPeriodStart), to: formatDate(s.currentPeriodEnd) }) });
  }
  if (s.readOnlyFrom && s.state !== 'trialing') items.push({ label: t('detail.stopsOn'), value: formatDate(s.readOnlyFrom) });
  items.push({ label: t('detail.amountDue'), value: formatMoney(s.amountDue) });
  return <DescriptionList items={items} />;
}

/** Bills as cards rather than a table: a customer has few of them, and this reads the same on a phone. */
export function BillCards({ bills, actions }: { bills: BillingInvoiceView[]; actions?: (bill: BillingInvoiceView) => ReactNode }) {
  const { t } = useAppTranslation('plans');
  if (bills.length === 0) return <EmptyState variant="inline" title={t('detail.noBills')} />;
  return (
    <ul className="divide-y divide-border">
      {bills.map((bill) => (
        <li key={bill.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2 font-medium text-text">
              {bill.number}
              <BillStatusChip bill={bill} />
            </p>
            <p className="text-sm text-text-muted">
              {bill.planName}, {formatDate(bill.issuedOn)}
              {bill.status === 'open' ? `. ${t('bills.due')} ${formatDate(bill.dueOn)}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className="flex flex-col items-end tabular-nums">
              <span className="font-semibold text-text">{formatMoney(bill.payable)}</span>
              {Number(bill.creditApplied) > 0 ? (
                <span className="text-xs text-text-muted">{t('bills.afterCredit', { total: formatMoney(bill.total), credit: formatMoney(bill.creditApplied) })}</span>
              ) : null}
            </span>
            {actions?.(bill)}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function BillFacts({ bill }: { bill: BillingInvoiceView }) {
  const { t } = useAppTranslation('plans');
  const items: { label: string; value: ReactNode }[] = [
    { label: t('bills.customer'), value: bill.subject.name },
    { label: t('bills.plan'), value: bill.planName },
    { label: t('bills.issued'), value: formatDate(bill.issuedOn) },
    { label: t('bills.due'), value: formatDate(bill.dueOn) },
    { label: t('bills.period'), value: bill.periodStart && bill.periodEnd ? t('detail.periodRange', { from: formatDate(bill.periodStart), to: formatDate(bill.periodEnd) }) : t('bills.startsWhenPaid') },
  ];
  if (bill.clientCount > 0) items.push({ label: t('bills.clients'), value: bill.clientCount });
  items.push({ label: t('bills.subtotal'), value: formatMoney(bill.subtotal) });
  if (bill.taxLabel) items.push({ label: `${bill.taxLabel} (${bill.taxRate}%)`, value: formatMoney(bill.taxAmount) });
  items.push({ label: t('bills.total'), value: <strong>{formatMoney(bill.total)}</strong> });
  if (Number(bill.creditApplied) > 0) {
    items.push({ label: t('bills.credit'), value: `− ${formatMoney(bill.creditApplied)}` }, { label: t('bills.payable'), value: <strong>{formatMoney(bill.payable)}</strong> });
  }
  if (bill.paidOn) items.push({ label: t('bills.paidOn'), value: formatDate(bill.paidOn) });
  if (bill.paymentReference) items.push({ label: t('bills.reference'), value: bill.paymentReference });
  if (bill.voidReason) items.push({ label: t('bills.voidReason'), value: bill.voidReason });
  if (bill.seller.name) items.push({ label: t('bills.seller'), value: [bill.seller.name, bill.seller.address, bill.seller.taxId].filter(Boolean).join(', ') });
  return <DescriptionList items={items} />;
}
