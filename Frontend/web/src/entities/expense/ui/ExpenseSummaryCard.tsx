import type { ReactNode } from 'react';

import { useExpensesTranslation } from '../../../shared/i18n/index.js';
import { Card } from '../../../shared/ui/index.js';

export interface ExpenseSummaryFact {
  label: string;
  value: ReactNode;
}

export interface ExpenseSummaryCardProps {
  /** The vendor's name (or the "No vendor" wording) and, when it has one, its GSTIN line, both already translated by the caller. */
  party: { name: string; detail: string };
  /** Key dates and short facts: number, date, payment, vendor bill number and date, due date. */
  facts: ExpenseSummaryFact[];
  /** The headline amount, a decimal string already formatted by the caller (never parsed here). */
  amount: string;
  /** Caption above the amount ("Total paid" or "Amount payable"). */
  amountLabel: string;
  /** Chips under the facts. */
  meta?: ReactNode;
}

/**
 * The header card of the expense page (design system section 10, detail page; T-4009 D4): the vendor with its GSTIN line, the
 * key facts, and the amount in `2xl` tabular figures. Pure presentation: every value is passed in.
 */
export function ExpenseSummaryCard({ party, facts, amount, amountLabel, meta }: ExpenseSummaryCardProps) {
  const { t } = useExpensesTranslation();
  return (
    <Card className="flex flex-col gap-5 p-5 shadow-card lg:flex-row lg:items-start lg:justify-between" data-testid="expense-summary">
      <div className="flex min-w-0 flex-col gap-4">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-text-muted">{t('expenses:summary.vendor')}</p>
          <p className="truncate text-md font-semibold text-text" title={party.name}>
            {party.name}
          </p>
          <p className="text-sm tabular-nums text-text-muted">{party.detail}</p>
        </div>
        <dl className="flex flex-wrap gap-x-8 gap-y-3">
          {facts.map((fact) => (
            <div key={fact.label} className="flex flex-col gap-0.5">
              <dt className="text-xs font-medium uppercase tracking-wide text-text-muted">{fact.label}</dt>
              <dd className="text-sm text-text">{fact.value}</dd>
            </div>
          ))}
        </dl>
        {meta ? <div className="flex flex-wrap items-center gap-2">{meta}</div> : null}
      </div>
      <div className="flex shrink-0 flex-col gap-1 lg:items-end lg:text-right">
        <p className="text-xs font-medium uppercase tracking-wide text-text-muted">{amountLabel}</p>
        <p className="text-2xl font-semibold tabular-nums text-text">{amount}</p>
      </div>
    </Card>
  );
}
