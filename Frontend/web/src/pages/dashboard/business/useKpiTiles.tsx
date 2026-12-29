import type { BusinessSummaryView } from '@books/shared';
import { HandCoins, Landmark, ReceiptText, ShoppingCart, TrendingUp, Wallet } from 'lucide-react';

import { useDrillDown } from './drillDown.js';
import type { DrillTarget } from './drillDown.js';
import type { KpiTileProps } from './KpiTile.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { isPositiveMoney } from '../../../shared/lib/money.js';

type Side = { amount: string; side: 'dr' | 'cr' };
/** A credit balance on cash or bank is money overdrawn. */
const signed = ({ amount, side }: Side) => (side === 'cr' && isPositiveMoney(amount) ? `-${amount}` : amount);

const NOTHING = { gross: '0.00', returns: '0.00', net: '0.00', changePct: null };
const NOTHING_OPEN = { openTotal: '0.00', overdue: '0.00', notDue: '0.00' };
/** Stands in until the figures arrive, so the tiles are on screen at once with their names. */
const WAITING = {
  period: { from: '', to: '' },
  sales: NOTHING,
  purchases: NOTHING,
  expenses: { total: '0.00', previousTotal: '0.00', changePct: null },
  cashBank: { cash: { amount: '0.00', side: 'dr' }, bank: { amount: '0.00', side: 'dr' }, total: { amount: '0.00', side: 'dr' }, ledgerCount: 0 },
  receivables: NOTHING_OPEN,
  payables: NOTHING_OPEN,
} as unknown as BusinessSummaryView;

/** The dashboard's figures as tiles, grey while `summary` is not there yet. A figure the server withheld (`null`) has no tile. */
export function useKpiTiles(summary: BusinessSummaryView | undefined): Partial<Record<DrillTarget, KpiTileProps>> {
  const { t } = useAppTranslation('dashboard');
  const links = useDrillDown();

  const { sales, purchases, expenses, cashBank, receivables, payables } = summary ?? WAITING;
  const window = summary ? { dateFrom: summary.period.from, dateTo: summary.period.to } : null;
  const common = (key: DrillTarget, empty: boolean) => ({
    label: t(`business.kpi.${key}.label`),
    href: window ? links.forPeriod(key, window) : null,
    loading: !window,
    ...(empty && window ? { hint: t(`business.kpi.${key}.empty`) } : {}),
  });
  const netOfReturns = (figure: { gross: string; returns: string }) => [
    { label: t('business.kpi.parts.gross'), amount: figure.gross },
    { label: t('business.kpi.parts.returns'), amount: figure.returns },
  ];
  const open = (figure: { overdue: string; notDue: string }) => [
    { label: t('business.kpi.parts.overdue'), amount: figure.overdue },
    { label: t('business.kpi.parts.notDue'), amount: figure.notDue },
  ];
  const nothing = (figure: { gross: string; returns: string }) => !isPositiveMoney(figure.gross) && !isPositiveMoney(figure.returns);

  return {
    ...(sales
      ? { sales: { ...common('sales', nothing(sales)), icon: TrendingUp, amount: sales.net, parts: netOfReturns(sales), changePct: sales.changePct, changeTone: 'sales' } }
      : {}),
    ...(receivables
      ? { receivables: { ...common('receivables', !isPositiveMoney(receivables.openTotal)), icon: HandCoins, amount: receivables.openTotal, parts: open(receivables) } }
      : {}),
    ...(cashBank
      ? {
          cashBank: {
            ...common('cashBank', cashBank.ledgerCount === 0),
            icon: Landmark,
            amount: signed(cashBank.total),
            parts: [
              { label: t('business.kpi.parts.bank'), amount: signed(cashBank.bank) },
              { label: t('business.kpi.parts.cash'), amount: signed(cashBank.cash) },
            ],
          },
        }
      : {}),
    ...(purchases ? { purchases: { ...common('purchases', nothing(purchases)), icon: ShoppingCart, amount: purchases.net, parts: netOfReturns(purchases), changePct: purchases.changePct } } : {}),
    ...(expenses
      ? {
          expenses: {
            ...common('expenses', !isPositiveMoney(expenses.total)),
            icon: ReceiptText,
            amount: expenses.total,
            parts: [
              { label: t('business.kpi.parts.thisPeriod'), amount: expenses.total },
              { label: t('business.kpi.parts.previousPeriod'), amount: expenses.previousTotal },
            ],
            changePct: expenses.changePct,
          },
        }
      : {}),
    ...(payables ? { payables: { ...common('payables', !isPositiveMoney(payables.openTotal)), icon: Wallet, amount: payables.openTotal, parts: open(payables) } } : {}),
  };
}
