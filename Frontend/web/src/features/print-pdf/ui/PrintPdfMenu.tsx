import { Download, Eye, Printer } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { ApiError } from '../../../shared/api/client.js';
import type { BlobDownload } from '../../../shared/api/client.js';
import { translateApiError, useAppTranslation } from '../../../shared/i18n/index.js';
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
  DropdownMenuTrigger,
  Skeleton,
  toast,
} from '../../../shared/ui/index.js';

type LoadPdf = (options?: { download?: boolean; signal?: AbortSignal }) => Promise<BlobDownload>;

export interface PrintPdfMenuProps {
  permission: string;
  doc: { number: string | null; status: string };
  load: LoadPdf;
  /** `button` on a document page, `icon` in a list row menu. */
  variant?: 'button' | 'icon';
}

/** How long a print tab's blob URL stays valid: long enough for the viewer to load and print. */
const PRINT_URL_LIFETIME_MS = 10 * 60 * 1000;

const isUnavailable = (error: unknown): boolean => error instanceof ApiError && error.status === 503;

/**
 * The "Print" menu of anything the server draws as a PDF: Preview in a dialog, Download, or Print in a new tab. Disabled for
 * a discarded document. The marks on the page ("Draft", "Cancelled") are the server's.
 */
export function PrintPdfMenu({ permission, doc, load, variant = 'button' }: PrintPdfMenuProps) {
  const { t } = useAppTranslation(['common']);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const label = doc.number ?? t('common:pdf.draft');
  const discarded = doc.status === 'discarded';
  const failure = (error: unknown) => toast({ tone: 'danger', title: isUnavailable(error) ? t('common:pdf.unavailable') : translateApiError(error) });

  async function download() {
    setBusy(true);
    try {
      const file = await load({ download: true });
      saveBlob(file.blob, file.contentDisposition, `${label}.pdf`);
      toast({ tone: 'success', title: t('common:pdf.toast.downloaded') });
    } catch (error) {
      failure(error);
    } finally {
      setBusy(false);
    }
  }

  async function print() {
    // Opened at once, from the click, so a pop-up blocker allows it; pointed at the PDF when it arrives.
    const tab = window.open('', '_blank');
    if (!tab) {
      toast({ tone: 'info', title: t('common:pdf.toast.popupBlocked') });
      return;
    }
    setBusy(true);
    try {
      const file = await load();
      const url = URL.createObjectURL(file.blob);
      tab.location.href = url;
      window.setTimeout(() => URL.revokeObjectURL(url), PRINT_URL_LIFETIME_MS);
    } catch (error) {
      tab.close();
      failure(error);
    } finally {
      setBusy(false);
    }
  }

  const trigger =
    variant === 'icon' ? (
      <Button type="button" variant="ghost" size="sm" disabled={discarded || busy} aria-label={t('common:pdf.rowLabel', { number: label })}>
        <Printer aria-hidden="true" className="h-4 w-4" />
      </Button>
    ) : (
      <Button type="button" variant="outline" disabled={discarded || busy} aria-label={t('common:pdf.menuLabel')}>
        <Printer aria-hidden="true" className="h-4 w-4" />
        {t('common:pdf.menu')}
      </Button>
    );

  return (
    <Can permission={permission}>
      {/* A list row opens the document on click; the menu and its dialog (portalled, but still React children) must not. */}
      <span className="inline-flex" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setPreviewOpen(true)}>
              <Eye aria-hidden="true" className="h-4 w-4" />
              {t('common:pdf.preview')}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => void download()}>
              <Download aria-hidden="true" className="h-4 w-4" />
              {t('common:pdf.download')}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => void print()}>
              <Printer aria-hidden="true" className="h-4 w-4" />
              {t('common:pdf.print')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {previewOpen ? <PreviewDialog load={load} label={label} onClose={() => setPreviewOpen(false)} /> : null}
      </span>
    </Can>
  );
}

interface PreviewDialogProps {
  load: LoadPdf;
  label: string;
  onClose: () => void;
}

type PreviewState = { status: 'loading' } | { status: 'ready'; url: string } | { status: 'error'; error: unknown };

/** The PDF in an `<iframe>` from a blob URL, which is revoked when the dialog closes or the fetch is retried. */
function PreviewDialog({ load, label, onClose }: PreviewDialogProps) {
  const { t } = useAppTranslation(['common']);
  const [state, setState] = useState<PreviewState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  // The caller hands a new function on every render; the dialog reads the file once.
  const current = useRef(load);

  useEffect(() => {
    const controller = new AbortController();
    let url: string | null = null;
    setState({ status: 'loading' });
    current.current({ signal: controller.signal })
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
  }, [attempt]);

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent
        className="inset-0 m-0 flex h-full w-full max-w-none flex-col rounded-none p-4 sm:m-auto sm:h-[90vh] sm:w-[calc(100vw-4rem)] sm:max-w-4xl sm:rounded-lg sm:p-6"
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{t('common:pdf.dialogTitle', { number: label })}</DialogTitle>
          <DialogDescription>{t('common:pdf.dialogDescription')}</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1">
          {state.status === 'loading' ? (
            <div className="flex h-full flex-col gap-3" aria-busy="true" aria-label={t('common:pdf.loading')}>
              <Skeleton className="h-8 w-48" />
              <Skeleton className="h-full w-full" />
            </div>
          ) : null}
          {state.status === 'ready' ? <iframe title={t('common:pdf.frameTitle', { number: label })} src={state.url} className="h-full w-full rounded-md border border-border bg-surface" /> : null}
          {state.status === 'error' ? (
            <div role="alert" className="flex h-full flex-col items-center justify-center gap-3 text-center">
              <p className="text-sm text-text">{isUnavailable(state.error) ? t('common:pdf.unavailable') : translateApiError(state.error)}</p>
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
