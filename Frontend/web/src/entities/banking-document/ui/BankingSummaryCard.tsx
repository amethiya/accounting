import type { ReactNode } from "react";

import { Card } from "../../../shared/ui/index.js";

export interface BankingSummaryFact {
  label: string;
  value: ReactNode;
}

export interface BankingSummaryCardProps {
  /** `Received from`, `Paid to` or the contra's source account. */
  partyLabel: string;
  partyName: string;
  /** Caption of the amount, for example "Amount received". */
  amountLabel: string;
  /** Key facts: account, mode, reference, date. */
  facts: BankingSummaryFact[];
  /** The headline amount, a decimal string already formatted by the caller (never parsed here). */
  amount: string;
  /** Under the amount: the advance badge and the on-account line. */
  note?: ReactNode;
}

/**
 * The header card of a banking document page (T-4010 D3, design system section 10 detail page): party, account, mode and
 * reference as facts, and the amount in `2xl` tabular figures. Pure presentation: every value is passed in.
 */
export function BankingSummaryCard({
  partyLabel,
  partyName,
  amountLabel,
  facts,
  amount,
  note,
}: BankingSummaryCardProps) {
  return (
    <Card className="flex flex-col gap-5 p-5 shadow-card lg:flex-row lg:items-start lg:justify-between">
      <div className="flex min-w-0 flex-col gap-4">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-text-muted">
            {partyLabel}
          </p>
          <p
            className="truncate text-md font-semibold text-text"
            title={partyName}
          >
            {partyName}
          </p>
        </div>
        <dl className="flex flex-wrap gap-x-8 gap-y-3">
          {facts.map((fact) => (
            <div key={fact.label} className="flex flex-col gap-0.5">
              <dt className="text-xs font-medium uppercase tracking-wide text-text-muted">
                {fact.label}
              </dt>
              <dd className="text-sm text-text">{fact.value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="flex shrink-0 flex-col gap-1 lg:items-end lg:text-right">
        <p className="text-xs font-medium uppercase tracking-wide text-text-muted">
          {amountLabel}
        </p>
        <p className="text-2xl font-semibold tabular-nums text-text">
          {amount}
        </p>
        {note ? (
          <div className="flex flex-wrap items-center gap-2 lg:justify-end">
            {note}
          </div>
        ) : null}
      </div>
    </Card>
  );
}
