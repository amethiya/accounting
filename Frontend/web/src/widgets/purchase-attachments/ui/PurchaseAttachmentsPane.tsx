import type { PurchaseAttachmentView } from '@books/shared';
import { Download, FileImage, FileText, Paperclip } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';

import { ATTACHMENTS_ANCHOR, isImageAttachment, usePurchaseAttachments } from '../../../entities/purchase-document/index.js';
import { DeletePurchaseAttachment } from '../../../features/delete-purchase-attachment/index.js';
import { UploadPurchaseAttachment } from '../../../features/upload-purchase-attachment/index.js';
import { fetchPurchaseAttachmentContent } from '../../../shared/api/purchase.js';
import { translateApiError, usePurchaseTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { splitFileSize } from '../../../shared/lib/file-size.js';
import { ApiErrorState, Button, SectionCard, Skeleton, toast, useMediaQuery } from '../../../shared/ui/index.js';

export interface PurchaseAttachmentsPaneProps {
  documentId: string;
  /** The document's status; upload is hidden once it is cancelled or discarded, delete shows on drafts only. */
  documentStatus: string;
  /** The review screen's client; the session's active company otherwise. Never typed in. */
  companyId?: string | undefined;
  /** Collapse into a section (below the totals) at 768 px and under. */
  collapsible?: boolean | undefined;
  /** The review screen: the reviewer sees and previews the source, upload and remove are not offered. */
  readOnly?: boolean | undefined;
}

/** The blob URL of one file, fetched with the session's auth headers and revoked on unmount and when the file changes. */
function usePreviewUrl(documentId: string, attachment: PurchaseAttachmentView | null, companyId?: string) {
  const [state, setState] = useState<{ id: string | null; url: string | null; loading: boolean; failed: boolean }>({ id: null, url: null, loading: false, failed: false });
  const attachmentId = attachment?.id ?? null;
  useEffect(() => {
    if (!attachmentId) {
      setState({ id: null, url: null, loading: false, failed: false });
      return;
    }
    const controller = new AbortController();
    let created: string | null = null;
    setState({ id: attachmentId, url: null, loading: true, failed: false });
    fetchPurchaseAttachmentContent(documentId, attachmentId, { signal: controller.signal, ...(companyId ? { companyId } : {}) })
      .then(({ blob }) => {
        if (controller.signal.aborted) return;
        created = URL.createObjectURL(blob);
        setState({ id: attachmentId, url: created, loading: false, failed: false });
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({ id: attachmentId, url: null, loading: false, failed: true });
      });
    return () => {
      controller.abort();
      if (created) URL.revokeObjectURL(created);
    };
  }, [documentId, attachmentId, companyId]);
  // Never hand out a URL that belongs to the previous file (it is revoked the moment the selection changes).
  return state.id === attachmentId ? state : { id: attachmentId, url: null, loading: attachmentId !== null, failed: false };
}

/**
 * Attachments of one purchase document (T-1412 D1): the file list (name, size, uploaded by, date), upload and remove, and
 * a preview area. Images show in an `<img>` and PDFs in an `<iframe>` from a blob URL made from an authenticated fetch.
 */
export function PurchaseAttachmentsPane({ documentId, documentStatus, companyId, collapsible = false, readOnly = false }: PurchaseAttachmentsPaneProps) {
  const { t } = usePurchaseTranslation();
  const formatSize = (bytes: number): string => {
    const { unit, value } = splitFileSize(bytes);
    return t(`purchase:attachments.size.${unit}`, { value });
  };
  const small = useMediaQuery('(max-width: 768px)');
  const query = usePurchaseAttachments(documentId, companyId);
  const items = query.data ?? [];
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = items.find((a) => a.id === selectedId) ?? items[0] ?? null;
  const preview = usePreviewUrl(documentId, selected, companyId);
  const [open, setOpen] = useState(false);
  const { hash } = useLocation();
  const loaded = !query.isLoading;
  useEffect(() => {
    // The list's paper-clip links here (`#attachments`); the section exists only after the bill has loaded.
    if (hash === `#${ATTACHMENTS_ANCHOR}` && loaded) document.getElementById(ATTACHMENTS_ANCHOR)?.scrollIntoView({ block: 'start' });
  }, [hash, loaded]);
  const canAttach = !readOnly && documentStatus !== 'voided' && documentStatus !== 'discarded';

  async function download(attachment: PurchaseAttachmentView) {
    try {
      const { blob } = await fetchPurchaseAttachmentContent(documentId, attachment.id, { download: true, ...(companyId ? { companyId } : {}) });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = attachment.fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch (error) {
      toast({ tone: 'danger', title: `${t('purchase:attachments.downloadFailed')} ${translateApiError(error)}` });
    }
  }

  const body = (
    <div className="flex flex-col gap-3">
      {canAttach ? <UploadPurchaseAttachment documentId={documentId} companyId={companyId} existingCount={items.length} /> : null}
      {query.error ? (
        <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('purchase:attachments.what')} />
      ) : query.isLoading ? (
        <Skeleton className="h-16 w-full" />
      ) : items.length === 0 ? (
        <p className="flex items-center gap-2 rounded-md bg-surface-muted px-3 py-2 text-sm text-text-muted">
          <Paperclip aria-hidden="true" className="h-4 w-4 shrink-0" />
          {t('purchase:attachments.empty')}
        </p>
      ) : (
        <ul aria-label={t('purchase:attachments.list')} className="flex flex-col divide-y divide-border overflow-hidden rounded-md border border-border">
          {items.map((a) => (
            <li key={a.id} className={`flex flex-wrap items-center gap-2 p-2 ${selected?.id === a.id ? 'bg-primary-subtle' : 'hover:bg-surface-muted'}`}>
              <button
                type="button"
                onClick={() => setSelectedId(a.id)}
                aria-label={t('purchase:attachments.preview.open', { name: a.fileName })}
                aria-current={selected?.id === a.id}
                className="flex min-w-0 flex-1 items-start gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-surface-muted text-text-muted">
                  {isImageAttachment(a.contentType) ? <FileImage className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-text">{a.fileName}</span>
                  <span className="block text-xs text-text-muted">
                    {formatSize(a.sizeBytes)} · {t('purchase:attachments.uploadedBy', { name: a.uploadedBy.name, date: formatDate(a.createdAt) })}
                  </span>
                </span>
              </button>
              <Button type="button" variant="ghost" size="sm" onClick={() => void download(a)} aria-label={`${t('purchase:attachments.download')} ${a.fileName}`}>
                <Download aria-hidden="true" className="h-4 w-4" />
                <span className="sr-only sm:not-sr-only">{t('purchase:attachments.download')}</span>
              </Button>
              {readOnly ? null : <DeletePurchaseAttachment documentId={documentId} companyId={companyId} attachment={a} documentStatus={documentStatus} />}
            </li>
          ))}
        </ul>
      )}
      {selected ? (
        <div className="overflow-hidden rounded-md border border-border bg-surface-muted" aria-label={t('purchase:attachments.preview.of', { name: selected.fileName })}>
          {preview.loading ? (
            <p className="p-4 text-sm text-text-muted">{t('purchase:attachments.preview.loading')}</p>
          ) : preview.failed ? (
            <p role="alert" className="p-4 text-sm text-danger">
              {t('purchase:attachments.preview.failed')}
            </p>
          ) : preview.url ? (
            isImageAttachment(selected.contentType) ? (
              <img src={preview.url} alt={t('purchase:attachments.preview.of', { name: selected.fileName })} className="mx-auto max-h-96 w-auto max-w-full object-contain" />
            ) : (
              <iframe src={preview.url} title={t('purchase:attachments.preview.of', { name: selected.fileName })} className="h-96 w-full border-0" />
            )
          ) : null}
        </div>
      ) : null}
    </div>
  );

  if (collapsible && small) {
    return (
      <section id={ATTACHMENTS_ANCHOR} className="rounded-lg border border-border bg-surface shadow-card">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="flex min-h-11 w-full items-center justify-between p-4 text-base font-semibold text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t('purchase:attachments.section', { count: items.length })}
        </button>
        {open ? <div className="border-t border-border p-4">{body}</div> : null}
      </section>
    );
  }
  return (
    <SectionCard id={ATTACHMENTS_ANCHOR} aria-label={t('purchase:attachments.title')} title={t('purchase:attachments.section', { count: items.length })}>
      {body}
    </SectionCard>
  );
}
