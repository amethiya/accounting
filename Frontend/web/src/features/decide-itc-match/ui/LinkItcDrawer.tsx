import type { ItcBooksView, ItcMatchRow } from '@books/shared';
import { useState } from 'react';

import { useItcCandidates, useSetItcDecision } from '../../../entities/gst/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { useDebouncedValue } from '../../../shared/hooks/useDebouncedValue.js';
import { translateApiError, useGstTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { formatMoney, compareMoney, subMoney } from '../../../shared/lib/money.js';
import { Button, Drawer, EmptyState, SearchInput, Skeleton, cn } from '../../../shared/ui/index.js';

export interface LinkItcDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  row: ItcMatchRow;
  period: string;
}

const HEADS = ['igst', 'cgst', 'sgst', 'cess'] as const;

/** The difference the link would leave per head: the portal figure less the books figure, only the non-zero ones. */
function previewDifference(row: ItcMatchRow, doc: ItcBooksView) {
  if (!row.portal) return [] as Array<{ head: string; amount: string }>;
  const portal = row.portal;
  return HEADS.map((head) => ({ head: head.toUpperCase(), amount: subMoney(portal[head], doc[head]) })).filter((d) => compareMoney(d.amount, '0.00') !== 0);
}

/** "Taxable 1,000.00 · IGST 0.00 · CGST 90.00 · SGST 90.00": head names are statutory terms and are not translated. */
function amountsLine(doc: ItcBooksView, taxableLabel: string): string {
  return [`${taxableLabel} ${formatMoney(doc.taxable)}`, ...HEADS.map((h) => `${h.toUpperCase()} ${formatMoney(doc[h])}`)].join(' · ');
}

/** The document number part of a 2B row key (`GSTIN|type|number|fy`), for naming the entry that already holds a bill. */
function numberOfRowKey(rowKey: string): string {
  return rowKey.split('|')[2] ?? rowKey;
}

/**
 * Link a 2B entry to one of the same supplier's unmatched books documents (T-1913 D6). Candidates come from the server (same GSTIN,
 * unmatched, in the window). A bill already taken by another entry is refused by the server and named here.
 */
export function LinkItcDrawer({ open, onOpenChange, row, period }: LinkItcDrawerProps) {
  const { t } = useGstTranslation();
  const [searchInput, setSearchInput] = useState('');
  const debounced = useDebouncedValue(searchInput.trim(), 300);
  const search = debounced.length >= 2 ? debounced : '';
  const candidates = useItcCandidates(open ? period : null, open ? row.key : null, search);
  const decide = useSetItcDecision();
  const [error, setError] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);

  async function link(doc: ItcBooksView) {
    setError(null);
    setPendingId(doc.id);
    try {
      await decide.mutateAsync({ rowKey: row.key, body: { action: 'link', documentType: doc.documentType, documentId: doc.id } });
      onOpenChange(false);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'GST_ITC_DOCUMENT_TAKEN') {
        const other = typeof e.params?.['rowKey'] === 'string' ? numberOfRowKey(e.params['rowKey']) : '';
        setError(other ? t('gst:itc.link.taken', { number: other }) : translateApiError(e));
      } else {
        setError(translateApiError(e));
      }
    } finally {
      setPendingId(null);
    }
  }

  const portal = row.portal;
  const items = candidates.data?.items ?? [];

  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      size="md"
      title={t('gst:itc.link.title')}
      description={portal ? t('gst:itc.link.description', { supplier: portal.supplierName ?? portal.supplierGstin, gstin: portal.supplierGstin }) : undefined}
    >
      <div className="flex flex-col gap-4">
        {portal ? (
          <dl className="grid grid-cols-2 gap-3 rounded-md border border-border bg-surface-muted p-3 text-sm">
            <div>
              <dt className="text-xs font-medium text-text-muted">{t('gst:itc.col.portalDocument')}</dt>
              <dd className="font-medium text-text">{portal.docNumber}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-text-muted">{t('gst:itc.col.date')}</dt>
              <dd className="tabular-nums text-text">{formatDate(portal.docDate)}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-text-muted">{t('gst:itc.col.taxable')}</dt>
              <dd className="tabular-nums text-text">{formatMoney(portal.taxable)}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-text-muted">{t('gst:itc.col.tax')}</dt>
              <dd className="tabular-nums text-text">{formatMoney(portal.igst)} / {formatMoney(portal.cgst)} / {formatMoney(portal.sgst)}</dd>
            </div>
          </dl>
        ) : null}
        <SearchInput value={searchInput} onChange={setSearchInput} placeholder={t('gst:itc.link.search')} aria-label={t('gst:itc.link.search')} />
        {error ? (
          <p role="alert" className="rounded-md border border-danger bg-danger-subtle p-3 text-sm text-danger">
            {error}
          </p>
        ) : null}
        {candidates.isPending ? (
          <div className="flex flex-col gap-2" aria-busy="true">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
        ) : candidates.isError ? (
          <p role="alert" className="text-sm text-danger">
            {translateApiError(candidates.error)}
          </p>
        ) : items.length === 0 ? (
          <EmptyState variant="inline" title={t('gst:itc.link.empty')} description={t('gst:itc.link.emptyHint')} />
        ) : (
          <ul className="flex flex-col gap-2">
            {items.map((doc) => {
              const diff = previewDifference(row, doc);
              return (
                <li key={`${doc.documentType}:${doc.id}`} className="rounded-md border border-border bg-surface p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-text">
                        {doc.number ?? doc.supplierBillNumber ?? '-'}
                        <span className="ml-2 text-xs font-normal text-text-muted">{t(`gst:itc.docType.${doc.documentType}`)}</span>
                      </p>
                      <p className="text-xs text-text-muted">
                        {doc.supplierBillNumber ? `${t('gst:itc.link.supplierBill')} ${doc.supplierBillNumber} · ` : ''}
                        {formatDate(doc.supplierBillDate ?? doc.date)}
                      </p>
                    </div>
                    <Button type="button" size="sm" disabled={decide.isPending} onClick={() => void link(doc)}>
                      {pendingId === doc.id ? t('gst:itc.link.linking') : t('gst:itc.link.choose')}
                    </Button>
                  </div>
                  <p className="mt-2 text-sm tabular-nums text-text">{amountsLine(doc, t('gst:itc.col.taxable'))}</p>
                  <p className={cn('mt-1 text-xs', diff.length > 0 ? 'text-danger' : 'text-success')}>
                    {diff.length === 0
                      ? t('gst:itc.link.noDifference')
                      : `${t('gst:itc.link.difference')}: ${diff.map((d) => `${d.head} ${formatMoney(d.amount)}`).join(', ')}`}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Drawer>
  );
}
