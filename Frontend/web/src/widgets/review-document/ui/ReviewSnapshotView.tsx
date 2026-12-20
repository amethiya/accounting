import type { ReviewSnapshot } from '@books/shared';
import { GitCompare } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';

import { snapshotCellText, snapshotLabelText } from '../../../entities/review-item/index.js';
import { useReviewTranslation } from '../../../shared/i18n/index.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { Button, cn } from '../../../shared/ui/index.js';

export interface ReviewSnapshotViewProps {
  snapshot: ReviewSnapshot | null;
  /** The document's type: picks the per-type labels for enum fields (T-4217 D2). */
  documentType?: string | undefined;
  /** Present when the document was submitted before: offers the "Changes since last submission" toggle. */
  previousSnapshot: ReviewSnapshot | null;
  /** Draws a before and after (the diff widget, supplied by the page: widgets do not import each other). */
  renderChanges: (before: ReviewSnapshot | null, after: ReviewSnapshot | null) => ReactNode;
}

/**
 * What the client entered, drawn generically from the review snapshot (T-1102 D5): the labelled
 * fields, every table with its columns and rows, and the totals. Document types add nothing here;
 * any snapshot in the shared shape renders. Labels are translated, money and dates are formatted
 * from the strings the snapshot carries.
 */
export function ReviewSnapshotView({ snapshot, documentType, previousSnapshot, renderChanges }: ReviewSnapshotViewProps) {
  const { t } = useReviewTranslation();
  const [showChanges, setShowChanges] = useState(false);

  if (!snapshot) return <p className="text-sm text-text-muted">{t('review:reviewScreen.snapshot.unavailable')}</p>;

  return (
    <div className="flex flex-col gap-4">
      {previousSnapshot ? (
        <div className="flex flex-col gap-3">
          <Button type="button" variant="outline" size="sm" className="self-start" aria-pressed={showChanges} onClick={() => setShowChanges((v) => !v)}>
            <GitCompare aria-hidden="true" className="h-4 w-4" />
            {showChanges ? t('review:reviewScreen.snapshot.hideChanges') : t('review:reviewScreen.snapshot.showChanges')}
          </Button>
          {showChanges ? renderChanges(previousSnapshot, snapshot) : null}
        </div>
      ) : null}

      {snapshot.fields.length > 0 ? (
        <dl className="grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-[10rem_1fr]">
          {snapshot.fields.map((field) => {
            const text = snapshotCellText(t, field.kind, field.key, field, documentType);
            return (
              <div key={field.key} className="contents">
                <dt className="text-sm text-text-muted">{snapshotLabelText(t, field.labelKey)}</dt>
                <dd className={cn('text-sm text-text', field.kind === 'money' && 'tabular-nums')}>{text || '—'}</dd>
              </div>
            );
          })}
        </dl>
      ) : null}

      {snapshot.tables.map((table) => (
        <section key={table.key} className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold text-text">{snapshotLabelText(t, table.labelKey)}</h3>
          <div className="overflow-x-auto rounded-md border border-border bg-surface">
            <table className="w-full min-w-[24rem] border-collapse text-sm">
              <thead className="bg-surface-muted text-xs uppercase tracking-wide text-text-muted">
                <tr>
                  {table.columns.map((c) => (
                    <th key={c.key} scope="col" className={cn('px-3 py-1.5 font-medium', c.kind === 'money' ? 'text-right' : 'text-left')}>
                      {snapshotLabelText(t, c.labelKey)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.map((row) => (
                  <tr key={row.key} className="border-t border-border align-top">
                    {table.columns.map((c) => (
                      <td key={c.key} className={cn('px-3 py-1.5', c.kind === 'money' ? 'text-right tabular-nums' : 'text-left')}>
                        {snapshotCellText(t, c.kind, c.key, row.cells[c.key], documentType)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}

      {snapshot.totals.length > 0 ? (
        <dl className="flex flex-col divide-y divide-border rounded-md border border-border bg-surface">
          {snapshot.totals.map((total) => (
            <div key={total.key} className="flex items-center justify-between gap-3 px-3 py-1.5 text-sm">
              <dt className="text-text-muted">{snapshotLabelText(t, total.labelKey)}</dt>
              <dd className="font-medium tabular-nums text-text">{formatMoney(total.value)}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}
