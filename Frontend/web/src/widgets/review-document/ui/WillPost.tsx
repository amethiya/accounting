import type { ReviewIssueView, ReviewSnapshot, VoucherPreview } from '@books/shared';
import { CircleAlert, CircleCheck, TriangleAlert } from 'lucide-react';

import { reviewIssueText, snapshotCellText, snapshotLabelText } from '../../../entities/review-item/index.js';
import { enumLabel, useReviewTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { StatusChip, cn } from '../../../shared/ui/index.js';

/** A zero side of a line is left blank, so the Dr/Cr columns read at a glance. */
const amountText = (amount: string): string => (/^0+(\.0+)?$/.test(amount) ? '' : formatMoney(amount));

const WARNING_KIND = 'warning' as const;

export interface WillPostProps {
  preview: VoucherPreview | null;
  validation: { blocking: ReviewIssueView[]; warnings: ReviewIssueView[] } | null;
  /** The document's snapshot and type: a stock document has no accounting entry, so its movement is listed from the snapshot (T-1208 D5). */
  snapshot?: ReviewSnapshot | null | undefined;
  documentType?: string | undefined;
}

const STOCK_TYPES = new Set(['stock_transfer', 'stock_adjustment', 'delivery_challan']);
/** Sales documents that post nothing to the books (T-1312 D6): a quotation, a proforma and an order move nothing; a challan moves stock. */
const NO_ENTRY_SALES_TYPES = new Set(['quotation', 'proforma_invoice', 'sales_order', 'purchase_order']);
/** A challan's snapshot also carries rates and tax; the stock view lists only what leaves the godown. */
const CHALLAN_STOCK_COLUMNS = new Set(['item', 'godown', 'quantity', 'unit']);

/**
 * "No accounting entry - stock movement only" (T-1208 D5): what an approval writes for a stock document, drawn from the
 * snapshot's lines (item, godown, in/out, quantity). Stock documents post nothing to the books, and their snapshots
 * carry quantities, never money.
 */
function StockMovement({ snapshot, documentType }: { snapshot: ReviewSnapshot | null; documentType: string }) {
  const { t } = useReviewTranslation();
  const lines = snapshot?.tables.find((table) => table.key === 'lines');
  const field = (key: string) => snapshot?.fields.find((f) => f.key === key);
  const from = snapshot ? snapshotCellText(t, 'ref', 'fromGodown', field('fromGodown')) : '';
  const to = snapshot ? snapshotCellText(t, 'ref', 'toGodown', field('toGodown')) : '';
  const transfer = documentType === 'stock_transfer';
  const challan = documentType === 'delivery_challan';
  const shown = (key: string): boolean => (challan ? CHALLAN_STOCK_COLUMNS.has(key) : key !== 'narration' && key !== 'reason');
  return (
    <section className="flex flex-col gap-2" aria-label={t('review:reviewScreen.willPost.label')}>
      <p className="text-sm font-medium text-text">{t('review:reviewScreen.willPost.stock.title')}</p>
      <p className="text-sm text-text-muted">{t('review:reviewScreen.willPost.stock.body')}</p>
      {transfer && (from || to) ? (
        <p className="text-sm text-text">
          {from || '—'} → {to || '—'}
        </p>
      ) : null}
      {lines && lines.rows.length > 0 ? (
        <div className="overflow-x-auto rounded-md border border-border bg-surface">
          <table className="w-full min-w-[20rem] border-collapse text-sm">
            <thead className="bg-header text-xs font-semibold text-header-foreground">
              <tr>
                {lines.columns
                  .filter((c) => shown(c.key))
                  .map((c) => (
                    <th key={c.key} scope="col" className={cn('px-3 py-1.5 font-medium', c.key === 'quantity' ? 'text-right' : 'text-left')}>
                      {snapshotLabelText(t, c.labelKey)}
                    </th>
                  ))}
              </tr>
            </thead>
            <tbody>
              {lines.rows.map((row) => (
                <tr key={row.key} className="border-t border-border align-top">
                  {lines.columns
                    .filter((c) => shown(c.key))
                    .map((c) => (
                      <td key={c.key} className={cn('px-3 py-1.5', c.key === 'quantity' ? 'text-right tabular-nums' : 'text-left')}>
                        {snapshotCellText(t, c.kind, c.key, row.cells[c.key])}
                      </td>
                    ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}

/**
 * "Will post" (T-1102 D5): exactly what an approval writes to the client's books, as a Dr/Cr table
 * with ledger and group names, the totals and a balanced indicator, then the validation list
 * (blocking problems in `danger`, warnings in `warning`; each carries an icon and its word).
 * Totals come from the server's decimal strings.
 */
export function WillPost({ preview, validation, snapshot = null, documentType }: WillPostProps) {
  const { t } = useReviewTranslation();
  const stock = !preview && documentType !== undefined && STOCK_TYPES.has(documentType);
  const noEntry = !preview && documentType !== undefined && NO_ENTRY_SALES_TYPES.has(documentType);
  return (
    <div className="flex flex-col gap-4">
      {noEntry ? (
        <section className="flex flex-col gap-2" aria-label={t('review:reviewScreen.willPost.label')}>
          <p className="text-sm font-medium text-text">{t('review:reviewScreen.willPost.noEntry.title')}</p>
          <p className="text-sm text-text-muted">{t(`review:reviewScreen.willPost.noEntry.body.${documentType as 'quotation' | 'sales_order' | 'purchase_order'}`)}</p>
        </section>
      ) : stock ? (
        <StockMovement snapshot={snapshot} documentType={documentType ?? ''} />
      ) : preview ? (
        <section className="flex flex-col gap-2" aria-label={t('review:reviewScreen.willPost.label')}>
          <p className="text-sm text-text-muted">
            {enumLabel(t, 'voucherType', preview.type as never)} · {formatDate(preview.date)}
            {preview.narration ? ` · ${preview.narration}` : ''}
          </p>
          <div className="overflow-x-auto rounded-md border border-border bg-surface">
            <table className="w-full min-w-[22rem] border-collapse text-sm">
              <thead className="bg-header text-xs font-semibold text-header-foreground">
                <tr>
                  <th scope="col" className="px-3 py-1.5 text-left font-medium">
                    {t('review:reviewScreen.willPost.ledger')}
                  </th>
                  <th scope="col" className="px-3 py-1.5 text-right font-medium">
                    {t('review:reviewScreen.willPost.debit')}
                  </th>
                  <th scope="col" className="px-3 py-1.5 text-right font-medium">
                    {t('review:reviewScreen.willPost.credit')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {preview.lines.map((line, index) => (
                  <tr key={`${line.ledgerId}-${index}`} className="border-t border-border align-top">
                    <td className="px-3 py-1.5">
                      <div className="text-text">{line.ledgerName}</div>
                      <div className="text-xs text-text-muted">{line.groupName}</div>
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{amountText(line.debit)}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{amountText(line.credit)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-border-strong bg-surface-muted font-semibold">
                  <th scope="row" className="px-3 py-1.5 text-left">
                    {t('review:reviewScreen.willPost.total')}
                  </th>
                  <td className="px-3 py-1.5 text-right tabular-nums">{formatMoney(preview.totalDebit)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{formatMoney(preview.totalCredit)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          <StatusChip tone={preview.balanced ? 'success' : 'danger'} size="md" className="self-start">
            {preview.balanced ? t('review:reviewScreen.willPost.balanced') : t('review:reviewScreen.willPost.unbalanced')}
          </StatusChip>
        </section>
      ) : (
        <p className="text-sm text-text-muted">{t('review:reviewScreen.willPost.none')}</p>
      )}

      {validation && (validation.blocking.length > 0 || validation.warnings.length > 0) ? (
        <section className="flex flex-col gap-2" aria-label={t('review:reviewScreen.validation.label')}>
          <ul className="flex flex-col gap-2">
            {validation.blocking.map((issue, i) => (
              <li key={`b-${i}`} className="flex items-start gap-2 rounded-md border border-danger bg-danger-subtle px-3 py-2 text-sm text-text" data-severity="blocking">
                <CircleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
                <span>
                  <span className="font-medium text-danger">{t('review:reviewScreen.validation.blocking')}: </span>
                  {reviewIssueText(issue.reason, issue.params)}
                </span>
              </li>
            ))}
            {validation.warnings.map((issue, i) => (
              <li key={`w-${i}`} className="flex items-start gap-2 rounded-md border border-warning bg-warning-subtle px-3 py-2 text-sm text-text" data-severity="warning">
                <TriangleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                <span>
                  <span className="font-medium text-warning">{t('review:reviewScreen.validation.warning')}: </span>
                  {reviewIssueText(issue.reason, issue.params, WARNING_KIND)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : validation ? (
        <p className="inline-flex items-center gap-1.5 text-sm text-text-muted">
          <CircleCheck aria-hidden="true" className="h-4 w-4 text-success" />
          {t('review:reviewScreen.validation.clean')}
        </p>
      ) : null}
    </div>
  );
}
