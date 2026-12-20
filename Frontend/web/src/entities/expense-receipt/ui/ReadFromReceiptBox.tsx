import type { ReceiptExtractionView } from '@books/shared';
import { useState } from 'react';

import { useExpensesTranslation } from '../../../shared/i18n/index.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { receiptWarningText } from '../model/failure.js';
import { totalsDiffer } from '../model/totals.js';

export interface ReadFromReceiptLive {
  cgst: string;
  sgst: string;
  igst: string;
  total: string;
}

/**
 * "Read from receipt" (T-1512 D4): what the reader found, read-only and collapsible, next to the live totals. When the
 * computed total differs from the receipt's by more than one rupee a warning shows both. Nothing here is saved.
 */
export function ReadFromReceiptBox({ extraction, live }: { extraction: ReceiptExtractionView; live: ReadFromReceiptLive | null }) {
  const { t } = useExpensesTranslation();
  const [open, setOpen] = useState(true);
  const rows: Array<{ key: string; label: string; value: string | null; liveValue: string | null }> = [
    { key: 'subtotal', label: t('expenses:receipts.read.subtotal'), value: extraction.subtotal, liveValue: null },
    { key: 'cgst', label: t('expenses:totals.cgst'), value: extraction.cgst, liveValue: live?.cgst ?? null },
    { key: 'sgst', label: t('expenses:totals.sgst'), value: extraction.sgst, liveValue: live?.sgst ?? null },
    { key: 'igst', label: t('expenses:totals.igst'), value: extraction.igst, liveValue: live?.igst ?? null },
    { key: 'total', label: t('expenses:receipts.read.total'), value: extraction.total, liveValue: live?.total ?? null },
  ].filter((r) => r.value !== null);
  const mismatch = extraction.total !== null && live !== null && totalsDiffer(extraction.total, live.total);
  const warnings = extraction.warnings.map((code) => receiptWarningText(t, code)).filter((w): w is string => w !== null);
  return (
    <section className="rounded-md border border-border bg-surface" data-testid="read-from-receipt">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between rounded-md px-4 py-2 text-sm font-medium text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {t('expenses:receipts.read.title')}
        <span aria-hidden="true" className="text-text-muted">
          {open ? '−' : '+'}
        </span>
      </button>
      {open ? (
        <div className="flex flex-col gap-2 border-t border-border px-4 py-3 text-sm">
          {rows.length === 0 ? <p className="text-text-muted">{t('expenses:receipts.read.nothing')}</p> : null}
          <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-1">
            {rows.map((r) => (
              <div key={r.key} className="contents" data-testid={`read-${r.key}`}>
                <dt className="text-text-muted">{r.label}</dt>
                <dd className="text-right tabular-nums">{formatMoney(r.value as string)}</dd>
              </div>
            ))}
          </dl>
          {mismatch && extraction.total !== null && live !== null ? (
            <p className="text-xs text-warning" role="status" data-testid="read-mismatch">
              {t('expenses:receipts.read.mismatch', { read: formatMoney(extraction.total), computed: formatMoney(live.total) })}
            </p>
          ) : null}
          {warnings.length > 0 ? (
            <ul className="list-disc pl-5 text-xs text-text-muted">
              {warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
