import type { GstDriftDoc, GstDriftFacts, GstDriftView, GstReturnStatus } from '@books/shared';
import { Link } from 'react-router-dom';

import { useGstDrift } from '../../../entities/gst/index.js';
import { billPath, debitNotePath } from '../../../entities/purchase-document/index.js';
import { creditNotePath, invoicePath } from '../../../entities/sales-document/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { useGstTranslation } from '../../../shared/i18n/index.js';
import { formatDate, formatDateTime } from '../../../shared/lib/dates.js';
import { formatMoney, sumMoney } from '../../../shared/lib/money.js';
import { ApiErrorState, CardSkeleton, Drawer } from '../../../shared/ui/index.js';

const LINK = 'font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

function docPath(doc: Pick<GstDriftDoc, 'type' | 'id'>): string {
  switch (doc.type) {
    case 'sales_invoice':
      return invoicePath(doc.id);
    case 'credit_note':
      return creditNotePath(doc.id);
    case 'purchase_bill':
      return billPath(doc.id);
    case 'debit_note':
      return debitNotePath(doc.id);
    case 'expense':
      return `/expenses/${doc.id}`;
    case 'gst_advance':
    case 'gst_advance_use':
      return '/gst/advances';
  }
}

const taxOf = (f: Pick<GstDriftFacts, 'igst' | 'cgst' | 'sgst' | 'cess'>) => sumMoney([f.igst, f.cgst, f.sgst, f.cess]);

function DocLine({ doc, children }: { doc: GstDriftDoc; children?: React.ReactNode }) {
  const { t } = useGstTranslation();
  return (
    <li className="flex flex-col gap-1 px-3 py-2 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <span className="flex flex-wrap items-center gap-2">
          {doc.viaShop ? (
            <span className="font-medium text-text">{doc.number ?? t('gst:drift.noNumber')}</span>
          ) : (
            <Link to={docPath(doc)} className={LINK}>
              {doc.number ?? t('gst:drift.noNumber')}
            </Link>
          )}
          <span className="text-text-muted">{t(`gst:drift.docType.${doc.type}`)}</span>
        </span>
        <span className="text-text-muted">{formatDate(doc.date)}</span>
      </div>
      {children}
    </li>
  );
}

function Totals({ taxable, tax }: { taxable: string; tax: string }) {
  const { t } = useGstTranslation();
  return (
    <span className="tabular-nums">
      {t('gst:drift.taxable')} {formatMoney(taxable)} · {t('gst:drift.tax')} {formatMoney(tax)}
    </span>
  );
}

function Group({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  const { t } = useGstTranslation();
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold text-text">
        {title} <span className="tabular-nums text-text-muted">({count})</span>
      </h3>
      {count === 0 ? <p className="text-sm text-text-muted">{t('gst:drift.none')}</p> : <ul className="divide-y divide-border rounded-md border border-border">{children}</ul>}
    </section>
  );
}

function DriftBody({ data }: { data: GstDriftView }) {
  const { t } = useGstTranslation();
  const delta = data.totalsDelta;
  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm text-text-muted">{t('gst:drift.snapshot', { date: formatDateTime(data.snapshotAt) })}</p>
      <dl className="grid grid-cols-2 gap-3 rounded-md border border-border bg-surface p-3 sm:grid-cols-5">
        {(
          [
            [t('gst:drift.deltaTaxable'), delta.taxable],
            [t('gst:gstr1.col.igst'), delta.igst],
            [t('gst:gstr1.col.cgst'), delta.cgst],
            [t('gst:gstr1.col.sgst'), delta.sgst],
            [t('gst:gstr1.col.cess'), delta.cess],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-xs font-medium text-text-muted">{label}</dt>
            <dd className="truncate text-sm font-semibold tabular-nums text-text">{formatMoney(value)}</dd>
          </div>
        ))}
        <p className="col-span-full text-xs text-text-muted">{t('gst:drift.deltaHelp')}</p>
      </dl>

      <Group title={t('gst:drift.added')} count={data.added.length}>
        {data.added.map((doc) => (
          <DocLine key={`a-${doc.type}-${doc.id}`} doc={doc}>
            <span className="text-text-muted">
              <Totals taxable={doc.taxable} tax={taxOf(doc)} />
            </span>
          </DocLine>
        ))}
      </Group>
      <Group title={t('gst:drift.removed')} count={data.removed.length}>
        {data.removed.map((doc) => (
          <DocLine key={`r-${doc.type}-${doc.id}`} doc={doc}>
            <span className="text-text-muted">
              <Totals taxable={doc.taxable} tax={taxOf(doc)} />
            </span>
          </DocLine>
        ))}
      </Group>
      <Group title={t('gst:drift.changed')} count={data.changed.length}>
        {data.changed.map((doc) => (
          <DocLine key={`c-${doc.type}-${doc.id}`} doc={doc}>
            <span className="flex flex-col gap-0.5 text-text-muted sm:flex-row sm:flex-wrap sm:items-center sm:gap-2">
              <Totals taxable={doc.before.taxable} tax={taxOf(doc.before)} />
              <span aria-label={t('gst:drift.to')}>{'→'}</span>
              <span className="text-text">
                <Totals taxable={doc.after.taxable} tax={taxOf(doc.after)} />
              </span>
            </span>
          </DocLine>
        ))}
      </Group>
    </div>
  );
}

export interface GstDriftDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnType: 'gstr1' | 'gstr3b';
  period: string;
  status: GstReturnStatus;
}

/** Added, removed and changed documents since the snapshot, with the totals delta and what to do about it (T-1914 D5). */
export function GstDriftDrawer({ open, onOpenChange, returnType, period }: GstDriftDrawerProps) {
  const { t } = useGstTranslation();
  const canLock = usePermission('accounting.edit');
  const query = useGstDrift(returnType, period, open);
  return (
    <Drawer open={open} onOpenChange={onOpenChange} title={t('gst:drift.title')} description={t('gst:drift.guidance')} size="lg">
      <div className="flex flex-col gap-4">
        {query.isError ? <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('gst:drift.what')} /> : null}
        {query.isPending ? <CardSkeleton className="h-40" /> : null}
        {query.data ? <DriftBody data={query.data} /> : null}
        {canLock ? (
          <p className="text-sm text-text-muted">
            <Link to="/accounting/settings" className={LINK}>
              {t('gst:drift.lockLink')}
            </Link>
          </p>
        ) : null}
      </div>
    </Drawer>
  );
}
