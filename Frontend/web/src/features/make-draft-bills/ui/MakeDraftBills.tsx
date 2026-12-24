import type { MakeDraftBillsResponse } from '@books/shared';
import { FilePlus2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { useMakeDraftBills } from '../../../entities/gst/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { translateApiError, useGstTranslation } from '../../../shared/i18n/index.js';
import { Alert, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../../shared/ui/index.js';

const LINK = 'font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

function Result({ result }: { result: MakeDraftBillsResponse }) {
  const { t } = useGstTranslation();
  const check = result.created.filter((b) => b.checkRate);
  return (
    <div aria-live="polite" className="flex max-h-[60vh] flex-col gap-4 overflow-y-auto">
      <Alert
        tone={result.created.length > 0 ? 'success' : 'info'}
        title={t('gst:itc.draft.made', { count: result.created.length })}
        description={[
          result.created.length > 0 ? t('gst:itc.draft.next') : '',
          result.newSuppliers > 0 ? t('gst:itc.draft.newSuppliers', { count: result.newSuppliers }) : '',
          result.left > 0 ? t('gst:itc.draft.left', { count: result.left }) : '',
        ]
          .filter(Boolean)
          .join(' ')}
      />
      {check.length > 0 ? (
        <section aria-label={t('gst:itc.draft.checkRate')}>
          <h4 className="text-sm font-semibold text-text">{t('gst:itc.draft.checkRate')}</h4>
          <p className="text-sm text-text-muted">{t('gst:itc.draft.checkRateHint')}</p>
          <ul className="mt-1 flex flex-col gap-1 text-sm">
            {check.map((b) => (
              <li key={b.rowKey}>
                <Link to={`/purchase/bills/${b.billId}`} className={LINK}>
                  {b.number}
                </Link>{' '}
                <span className="text-text-muted">{b.supplierName}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {result.skipped.length > 0 ? (
        <section aria-label={t('gst:itc.draft.skipped')}>
          <h4 className="text-sm font-semibold text-text">{t('gst:itc.draft.skipped')}</h4>
          <ul className="mt-1 flex flex-col gap-1 text-sm">
            {result.skipped.map((b) => (
              <li key={b.rowKey}>
                <span className="font-medium text-text">{b.number}</span> <span className="text-text-muted">{b.supplierName}</span>: {t(`gst:itc.draft.skip.${b.reason}`)}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

/** Turns every bill of the month that only the supplier reported into a draft (T-5703). Needs `gst.edit` and `purchase.create`. */
export function MakeDraftBills({ period, periodLabel, waiting }: { period: string; periodLabel: string; waiting: number }) {
  const { t } = useGstTranslation();
  const canEdit = usePermission('gst.edit');
  const canCreateBill = usePermission('purchase.create');
  const make = useMakeDraftBills();
  const [open, setOpen] = useState(false);
  if (!canEdit || !canCreateBill || (waiting === 0 && !open)) return null;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface p-4">
      <div className="min-w-0">
        <p className="text-sm font-medium text-text">{t('gst:itc.draft.waiting', { count: waiting })}</p>
        <p className="text-sm text-text-muted">{t('gst:itc.draft.waitingHint')}</p>
      </div>
      <Button
        type="button"
        onClick={() => {
          make.reset();
          setOpen(true);
        }}
      >
        <FilePlus2 aria-hidden="true" className="size-4" />
        {t('gst:itc.draft.makeAll')}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('gst:itc.draft.title', { period: periodLabel })}</DialogTitle>
            <DialogDescription>{t('gst:itc.draft.body')}</DialogDescription>
          </DialogHeader>
          {make.data ? <Result result={make.data} /> : null}
          {make.isError ? <Alert tone="danger" title={translateApiError(make.error)} /> : null}
          <DialogFooter>
            {make.data ? (
              <>
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                  {t('gst:itc.draft.close')}
                </Button>
                <Button asChild>
                  <Link to="/purchase/bills?status=draft">{t('gst:itc.draft.openAll')}</Link>
                </Button>
              </>
            ) : (
              <>
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                  {t('gst:itc.ignore.cancel')}
                </Button>
                <Button type="button" loading={make.isPending} onClick={() => make.mutate({ period })}>
                  {t('gst:itc.draft.confirm')}
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
