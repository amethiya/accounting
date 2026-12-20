import type { ReviewSnapshot } from '@books/shared';
import { ArrowRight } from 'lucide-react';

import { snapshotCellText } from '../../../entities/review-item/index.js';
import { useReviewTranslation } from '../../../shared/i18n/index.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { cn } from '../../../shared/ui/index.js';
import type { RowChange, RowStatus, TableChange } from '../model/diff.js';
import { diffSnapshots } from '../model/diff.js';
import { snapshotLabel } from '../model/labels.js';

const STATUS_TINT: Record<RowStatus, string> = {
  added: 'bg-success-subtle',
  removed: 'bg-danger-subtle',
  changed: 'bg-warning-subtle',
};

function Change({ before, after, numeric }: { before: string; after: string; numeric?: boolean }) {
  const { t } = useReviewTranslation();
  return (
    <span className={cn('inline-flex flex-wrap items-baseline gap-x-2 gap-y-0.5', numeric && 'justify-end')}>
      <span className="text-text-muted line-through decoration-1">
        <span className="sr-only">{t('review:diff.was')} </span>
        {before || t('review:diff.empty')}
      </span>
      <ArrowRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0 self-center text-text-subtle" />
      <span className="font-medium text-text">
        <span className="sr-only">{t('review:diff.now')} </span>
        {after || t('review:diff.empty')}
      </span>
    </span>
  );
}

function TableDiff({ table, documentType }: { table: TableChange; documentType?: string | undefined }) {
  const { t } = useReviewTranslation();
  return (
    <section className="flex flex-col gap-2">
      <h4 className="text-sm font-semibold text-text">{snapshotLabel(t, table.labelKey)}</h4>
      <div className="overflow-x-auto rounded-md border border-border bg-surface">
        <table className="w-full min-w-[30rem] border-collapse text-sm">
          <thead className="bg-surface-muted text-xs uppercase tracking-wide text-text-muted">
            <tr>
              <th scope="col" className="w-24 px-3 py-2 text-left font-medium">
                {t('review:diff.column.change')}
              </th>
              {table.columns.map((c) => (
                <th key={c.key} scope="col" className={cn('px-3 py-2 font-medium', c.kind === 'money' ? 'text-right' : 'text-left')}>
                  {snapshotLabel(t, c.labelKey)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row) => (
              <RowDiff key={row.rowKey} row={row} table={table} documentType={documentType} />
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function RowDiff({ row, table, documentType }: { row: RowChange; table: TableChange; documentType?: string | undefined }) {
  const { t } = useReviewTranslation();
  return (
    <tr className={cn('border-t border-border align-top', STATUS_TINT[row.status])} data-testid={`diff-row-${row.status}`}>
      <th scope="row" className="px-3 py-2 text-left text-xs font-semibold text-text">
        {t(`review:diff.row.${row.status}`)}
      </th>
      {table.columns.map((c) => {
        const before = row.before?.[c.key] ?? null;
        const after = row.after?.[c.key] ?? null;
        const numeric = c.kind === 'money';
        const cls = cn('px-3 py-2', numeric ? 'text-right tabular-nums' : 'text-left');
        const bt = snapshotCellText(t, c.kind, c.key, before, documentType);
        const at = snapshotCellText(t, c.kind, c.key, after, documentType);
        if (row.status === 'changed' && row.changedColumns.includes(c.key)) {
          return (
            <td key={c.key} className={cls}>
              <Change before={bt} after={at} numeric={numeric} />
            </td>
          );
        }
        const shown = row.status === 'removed' ? bt : at;
        return (
          <td key={c.key} className={cn(cls, row.status === 'removed' && 'text-text-muted line-through decoration-1', row.status === 'changed' && 'text-text-muted')}>
            {shown}
          </td>
        );
      })}
    </tr>
  );
}

export interface ReviewDiffProps {
  before: ReviewSnapshot | null;
  after: ReviewSnapshot | null;
  /** The document's type: picks the per-type labels for enum fields (T-4217 D2). */
  documentType?: string | undefined;
}

/**
 * Before and after of one document, from two review snapshots (T-1005 D3): changed fields as
 * old to new, table rows added, removed and changed, and the totals. Colour is never the only
 * cue: every row carries its word (Added, Removed, Changed). Money and dates are formatted from
 * the strings the snapshot carries.
 */
export function ReviewDiff({ before, after, documentType }: ReviewDiffProps) {
  const { t } = useReviewTranslation();
  const diff = diffSnapshots(before, after);
  if (!before || !after) return <p className="text-sm text-text-muted">{t('review:diff.unavailable')}</p>;
  if (diff.empty) return <p className="text-sm text-text-muted">{t('review:diff.none')}</p>;

  return (
    <div className="flex flex-col gap-4">
      {diff.fields.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h4 className="text-sm font-semibold text-text">{t('review:diff.fields')}</h4>
          <dl className="flex flex-col divide-y divide-border rounded-md border border-border bg-surface">
            {diff.fields.map((f) => (
              <div key={f.key} className="grid grid-cols-1 gap-1 bg-warning-subtle px-3 py-2 sm:grid-cols-[10rem_1fr]">
                <dt className="text-sm text-text-muted">{snapshotLabel(t, f.labelKey)}</dt>
                <dd className="text-sm">
                  <Change before={snapshotCellText(t, f.kind, f.key, f.before, documentType)} after={snapshotCellText(t, f.kind, f.key, f.after, documentType)} />
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}
      {diff.tables.map((table) => (
        <TableDiff key={table.key} table={table} documentType={documentType} />
      ))}
      {diff.totals.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h4 className="text-sm font-semibold text-text">{t('review:diff.totals')}</h4>
          <dl className="flex flex-col divide-y divide-border rounded-md border border-border bg-surface">
            {diff.totals.map((total) => (
              <div key={total.key} className="grid grid-cols-1 gap-1 bg-warning-subtle px-3 py-2 sm:grid-cols-[10rem_1fr]">
                <dt className="text-sm text-text-muted">{snapshotLabel(t, total.labelKey)}</dt>
                <dd className="text-sm tabular-nums">
                  <Change before={total.before === null ? '' : formatMoney(total.before)} after={total.after === null ? '' : formatMoney(total.after)} />
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}
    </div>
  );
}
