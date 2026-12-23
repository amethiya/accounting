import type { SharedInvoice } from '@books/shared';
import { Download } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { ApiError } from '../../shared/api/client.js';
import { fetchSharedInvoicePdf, lookupSharedInvoice } from '../../shared/api/salesShare.js';
import { translateApiError, useSalesTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { saveBlob } from '../../shared/lib/download.js';
import { formatMoney } from '../../shared/lib/money.js';
import { Alert, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Skeleton, StatusChip } from '../../shared/ui/index.js';
import { AuthLayout } from '../../widgets/auth-layout/index.js';

/** Reads `#token=…`. The link carries it in the fragment, so no server, log or Referer ever sees it. */
function readToken(): string | null {
  const token = new URLSearchParams(window.location.hash.replace(/^#/, '')).get('token');
  return token && token.length > 0 ? token : null;
}

type State = { kind: 'loading' } | { kind: 'invalid' } | { kind: 'error'; error: unknown } | { kind: 'ready'; invoice: SharedInvoice };

const TONE = { due: 'warning', paid: 'success', cancelled: 'danger' } as const;

/**
 * `/shared/invoice` (M23): what a customer sees after opening a shared link. Public, no login, one invoice, read only. The
 * token stays in the address bar, unlike the one-time invitation: customers bookmark, reload and forward this page, and the
 * link gives nothing beyond what they were sent.
 */
export function SharedInvoicePage() {
  const { t } = useSalesTranslation();
  const [token, setToken] = useState<string | null>(readToken);
  const [state, setState] = useState<State>(token ? { kind: 'loading' } : { kind: 'invalid' });
  const [attempt, setAttempt] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const looked = useRef<number | null>(null);

  useEffect(() => {
    // A second link opened in the same tab only changes the fragment.
    function onHashChange() {
      setToken(readToken());
      setAttempt((n) => n + 1);
    }
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    if (looked.current === attempt) return;
    looked.current = attempt;
    setDownloadError(null);
    if (!token) {
      setState({ kind: 'invalid' });
      return;
    }
    setState({ kind: 'loading' });
    // An answer that arrives after a newer lookup started is dropped.
    const current = () => looked.current === attempt;
    lookupSharedInvoice(token)
      .then((invoice) => current() && setState({ kind: 'ready', invoice }))
      .catch((error: unknown) => {
        if (!current()) return;
        const invalid = error instanceof ApiError && (error.reason === 'SALES_SHARE_INVALID' || error.status === 400);
        setState(invalid ? { kind: 'invalid' } : { kind: 'error', error });
      });
  }, [token, attempt]);

  async function download(invoice: SharedInvoice) {
    if (!token) return;
    setDownloading(true);
    setDownloadError(null);
    try {
      const file = await fetchSharedInvoicePdf(token);
      saveBlob(file.blob, file.contentDisposition, `${invoice.number.replace(/[^A-Za-z0-9_-]+/g, '-')}.pdf`);
    } catch (error) {
      setDownloadError(translateApiError(error));
    } finally {
      setDownloading(false);
    }
  }

  const invoice = state.kind === 'ready' ? state.invoice : null;
  return (
    <AuthLayout>
      <Card>
        <CardHeader>
          <CardTitle>{invoice ? t('sales:shared.title', { number: invoice.number }) : t('sales:shared.titlePlain')}</CardTitle>
          {invoice ? <CardDescription>{t('sales:shared.from', { company: invoice.companyName, customer: invoice.customerName })}</CardDescription> : null}
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {state.kind === 'loading' ? (
            <div className="flex flex-col gap-2" aria-busy="true">
              <Skeleton className="h-6 w-2/3" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : null}
          {state.kind === 'invalid' ? <Alert tone="danger" title={t('sales:shared.invalid.title')} description={t('sales:shared.invalid.body')} /> : null}
          {state.kind === 'error' ? (
            <div className="flex flex-col gap-3">
              <Alert tone="danger" title={translateApiError(state.error)} />
              <Button type="button" variant="secondary" onClick={() => setAttempt((n) => n + 1)}>
                {t('common:actions.retry')}
              </Button>
            </div>
          ) : null}

          {invoice ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm text-text-muted">{t(invoice.status === 'due' ? 'sales:shared.amountDue' : 'sales:shared.total')}</p>
                  <p className="text-2xl font-semibold tabular-nums text-text">{formatMoney(invoice.status === 'due' ? invoice.amountDue : invoice.grandTotal)}</p>
                </div>
                <StatusChip tone={TONE[invoice.status]}>{t(`sales:shared.status.${invoice.status}`)}</StatusChip>
              </div>

              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                <dt className="text-text-muted">{t('sales:shared.date')}</dt>
                <dd className="tabular-nums text-text">{formatDate(invoice.date)}</dd>
                {invoice.dueDate ? (
                  <>
                    <dt className="text-text-muted">{t('sales:shared.dueDate')}</dt>
                    <dd className="tabular-nums text-text">{formatDate(invoice.dueDate)}</dd>
                  </>
                ) : null}
                {invoice.status === 'due' ? (
                  <>
                    <dt className="text-text-muted">{t('sales:shared.total')}</dt>
                    <dd className="tabular-nums text-text">{formatMoney(invoice.grandTotal)}</dd>
                  </>
                ) : null}
              </dl>

              {invoice.status === 'cancelled' ? <Alert tone="warning" title={t('sales:shared.cancelled')} /> : null}

              {invoice.upi ? (
                <section aria-label={t('sales:shared.pay.title')} className="flex flex-col items-center gap-3 rounded-lg border border-border p-4 text-center">
                  <h2 className="font-medium text-text">{t('sales:shared.pay.title')}</h2>
                  <img src={invoice.upi.qr} alt={t('sales:shared.pay.qrAlt', { amount: formatMoney(invoice.amountDue) })} className="h-48 w-48 rounded-md" />
                  <p className="break-all text-sm text-text-muted">{t('sales:shared.pay.upiId', { upiId: invoice.upi.upiId })}</p>
                  {/* A payment link only opens on a phone that has a UPI app. */}
                  <Button asChild className="w-full md:hidden">
                    <a href={invoice.upi.uri}>{t('sales:shared.pay.open')}</a>
                  </Button>
                  <p className="text-xs text-text-muted">{t('sales:shared.pay.note', { company: invoice.companyName })}</p>
                </section>
              ) : null}

              <Button type="button" variant="secondary" disabled={downloading} onClick={() => void download(invoice)}>
                <Download aria-hidden="true" className="h-4 w-4" />
                {downloading ? t('sales:shared.downloading') : t('sales:shared.download')}
              </Button>
              {downloadError ? <Alert tone="danger" title={downloadError} /> : null}
              <p className="text-center text-xs text-text-muted">{t('sales:shared.expires', { date: formatDate(invoice.expiresAt) })}</p>
            </>
          ) : null}
        </CardContent>
      </Card>
    </AuthLayout>
  );
}
