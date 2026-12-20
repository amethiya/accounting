import type { ReactNode } from 'react';

import { usePurchaseTranslation } from '../../../shared/i18n/index.js';
import { Card } from '../../../shared/ui/index.js';

export interface PurchaseDocumentFact {
  label: string;
  value: ReactNode;
}

export interface PurchaseSummaryCardProps {
  /** The supplier's name and, when it has one, its GSTIN (shown under the name). */
  party: { name: string; gstin?: string | null | undefined };
  /** Key dates and short facts: document number, supplier bill number and date, due date. */
  facts: PurchaseDocumentFact[];
  /** The headline amount, a decimal string already formatted by the caller (never parsed here). */
  amount: string;
  /** Caption above the amount; defaults to "Amount payable". */
  amountLabel?: string | undefined;
  /** Chips under the party and facts: ITC and reverse-charge facts. */
  meta?: ReactNode;
  /** Under the amount: the settlement chip and the balance still due. */
  settlement?: ReactNode;
}

/**
 * The header card of a purchase document page (design system section 10, detail page): the supplier with its GSTIN, the
 * key dates, ITC and RCM facts as chips, and the amount in `2xl` tabular figures. Pure presentation: every value is passed in.
 */
export function PurchaseSummaryCard({ party, facts, amount, amountLabel, meta, settlement }: PurchaseSummaryCardProps) {
  const { t } = usePurchaseTranslation();
  return (
    <Card className="flex flex-col gap-5 p-5 shadow-card lg:flex-row lg:items-start lg:justify-between">
      <div className="flex min-w-0 flex-col gap-4">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-text-muted">{t('purchase:summary.supplier')}</p>
          <p className="truncate text-md font-semibold text-text" title={party.name}>
            {party.name}
          </p>
          <p className="text-sm tabular-nums text-text-muted">{party.gstin ? t('purchase:bill.gstin', { gstin: party.gstin }) : t('purchase:supplier.unregistered')}</p>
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
        <p className="text-xs font-medium uppercase tracking-wide text-text-muted">{amountLabel ?? t('purchase:summary.amount')}</p>
        <p className="text-2xl font-semibold tabular-nums text-text">{amount}</p>
        {settlement ? <div className="flex flex-wrap items-center gap-2 lg:justify-end">{settlement}</div> : null}
      </div>
    </Card>
  );
}
