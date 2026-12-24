import { Download, Eye, Printer } from 'lucide-react';
import { useEffect, useState } from 'react';

import { ApiError } from '../../../shared/api/client.js';
import { fetchSalesPdf, hasPdfCopies } from '../../../shared/api/salesPdf.js';
import type { SalesPdfCopy, SalesPdfType } from '../../../shared/api/salesPdf.js';
import { translateApiError, useSalesTranslation } from '../../../shared/i18n/index.js';
import { saveBlob } from '../../../shared/lib/download.js';
import {
  Button,
  Can,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  SegmentedControl,
  Skeleton,
  toast,
} from '../../../shared/ui/index.js';

export interface PrintSalesDocumentProps {
  type: SalesPdfType;
  doc: { id: string; number: string | null; status: string };
  /** `button` on a document page, `icon` in a list row menu. */
  variant?: 'button' | 'icon';
}

const COPIES: readonly SalesPdfCopy[] = ['original', 'duplicate', 'triplicate'];
/** How long a print tab's blob URL stays valid: long enough for the viewer to load and print. */
const PRINT_URL_LIFETIME_MS = 10 * 60 * 1000;

const isUnavailable = (error: unknown): boolean => error instanceof ApiError && (error.status === 503 || error.reason === 'SALES_PDF_UNAVAILABLE');

/**
 * "Print" menu of a sales document (T-1314 D1, `sales.print`): Preview in a dialog, Download, or Print in a new tab.
 * Invoices and challans choose a copy first. Disabled for a discarded document. The server draws the PDF, including
 * the "Draft" and "Cancelled" marks; nothing is marked here.
 */
export function PrintSalesDocument({ type, doc, variant = 'button' }: PrintSalesDocumentProps) {
  const { t } = useSalesTranslation();
  const [copy, setCopy] = useState<SalesPdfCopy>('original');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const copies = hasPdfCopies(type);
  const label = doc.number ?? t('sales:list.draft');
  const discarded = doc.status === 'discarded';

  async function download() {
    setBusy(true);
    try {
      const file = await fetchSalesPdf(type, doc.id, { copy, download: true });
      saveBlob(file.blob, file.contentDisposition, `${label}.pdf`);
      toast({ tone: 'success', title: t('sales:print.toast.downloaded') });
    } catch (error) {
      toast({ tone: 'danger', title: isUnavailable(error) ? t('sales:print.unavailable') : translateApiError(error) });
    } finally {
      setBusy(false);
    }
  }

  async function print() {
    // Opened at once, from the click, so a pop-up blocker allows it; pointed at the PDF when it arrives.
    const tab = window.open('', '_blank');
    if (!tab) {
      toast({ tone: 'info', title: t('sales:print.toast.popupBlocked') });
      return;
    }
    setBusy(true);
    try {
      const file = await fetchSalesPdf(type, doc.id, { copy });
      const url = URL.createObjectURL(file.blob);
      tab.location.href = url;
      window.setTimeout(() => URL.revokeObjectURL(url), PRINT_URL_LIFETIME_MS);
    } catch (error) {
      tab.close();
      toast({ tone: 'danger', title: isUnavailable(error) ? t('sales:print.unavailable') : translateApiError(error) });
    } finally {
      setBusy(false);
    }
  }

  const trigger =
    variant === 'icon' ? (
      <Button type="button" variant="ghost" size="sm" disabled={discarded || busy} aria-label={t('sales:print.rowLabel', { number: label })}>
        <Printer aria-hidden="true" className="h-4 w-4" />
      </Button>
    ) : (
      <Button type="button" variant="outline" disabled={discarded || busy} aria-label={t('sales:print.menuLabel')}>
        <Printer aria-hidden="true" className="h-4 w-4" />
        {t('sales:print.menu')}
      </Button>
    );

  return (
    <Can permission="sales.print">
      {/* A list row opens the document on click; the menu and its dialog (portalled, but still React children) must not. */}
      <span className="inline-flex" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {copies ? (
              <>
                <DropdownMenuLabel>{t('sales:print.copy.label')}</DropdownMenuLabel>
                <DropdownMenuRadioGroup value={copy} onValueChange={(v) => setCopy(v as SalesPdfCopy)}>
                  {COPIES.map((c) => (
                    <DropdownMenuRadioItem key={c} value={c} onSelect={(event) => event.preventDefault()}>
                      {t(`sales:print.copy.${c}`)}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
                <DropdownMenuSeparator />
              </>
            ) : null}
            <DropdownMenuItem onSelect={() => setPreviewOpen(true)}>
              <Eye aria-hidden="true" className="h-4 w-4" />
              {t('sales:print.preview')}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => void download()}>
              <Download aria-hidden="true" className="h-4 w-4" />
              {t('sales:print.download')}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => void print()}>
              <Printer aria-hidden="true" className="h-4 w-4" />
              {t('sales:print.print')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {previewOpen ? <PreviewDialog type={type} id={doc.id} label={label} copy={copy} onCopyChange={setCopy} onClose={() => setPreviewOpen(false)} /> : null}
      </span>
    </Can>
  );
}

interface PreviewDialogProps {
  type: SalesPdfType;
  id: string;
  label: string;
  copy: SalesPdfCopy;
  onCopyChange: (copy: SalesPdfCopy) => void;
  onClose: () => void;
}

type PreviewState = { status: 'loading' } | { status: 'ready'; url: string } | { status: 'error'; error: unknown };

/** The PDF in an `<iframe>` from a blob URL, which is revoked when the copy changes or the dialog closes. */
function PreviewDialog({ type, id, label, copy, onCopyChange, onClose }: PreviewDialogProps) {
  const { t } = useSalesTranslation();
  const [state, setState] = useState<PreviewState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const copies = hasPdfCopies(type);

  useEffect(() => {
    const controller = new AbortController();
    let url: string | null = null;
    setState({ status: 'loading' });
    fetchSalesPdf(type, id, { copy, signal: controller.signal })
      .then((file) => {
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(file.blob);
        setState({ status: 'ready', url });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setState({ status: 'error', error });
      });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [type, id, copy, attempt]);

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent
        className="inset-0 m-0 flex h-full w-full max-w-none flex-col rounded-none p-4 sm:m-auto sm:h-[90vh] sm:w-[calc(100vw-4rem)] sm:max-w-4xl sm:rounded-lg sm:p-6"
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{t('sales:print.dialogTitle', { number: label })}</DialogTitle>
          <DialogDescription>{t('sales:print.dialogDescription')}</DialogDescription>
        </DialogHeader>
        {copies ? (
          <SegmentedControl
            aria-label={t('sales:print.copy.label')}
            options={COPIES.map((c) => ({ value: c, label: t(`sales:print.copy.${c}`) }))}
            value={copy}
            onValueChange={(v) => onCopyChange(v as SalesPdfCopy)}
          />
        ) : null}
        <div className="min-h-0 flex-1">
          {state.status === 'loading' ? (
            <div className="flex h-full flex-col gap-3" aria-busy="true" aria-label={t('sales:print.loading')}>
              <Skeleton className="h-8 w-48" />
              <Skeleton className="h-full w-full" />
            </div>
          ) : null}
          {state.status === 'ready' ? <iframe title={t('sales:print.frameTitle', { number: label })} src={state.url} className="h-full w-full rounded-md border border-border bg-surface" /> : null}
          {state.status === 'error' ? (
            <div role="alert" className="flex h-full flex-col items-center justify-center gap-3 text-center">
              <p className="text-sm text-text">{isUnavailable(state.error) ? t('sales:print.unavailable') : translateApiError(state.error)}</p>
              <Button type="button" variant="outline" onClick={() => setAttempt((n) => n + 1)}>
                {t('common:actions.retry')}
              </Button>
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
