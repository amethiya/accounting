import { GST_2B_JSON_MAX_BYTES, GST_2B_XLSX_MAX_BYTES } from '@books/shared';
import type { Gst2bUploadView } from '@books/shared';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, FileJson, UploadCloud } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { DragEvent } from 'react';

import {
  useGst2bUpload,
  useRetryGst2bUpload,
  useUploadGstr2b,
} from '../../../entities/gst/index.js';
import { gstKeys } from '../../../shared/api/gst.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { i18n, translateApiError, useGstTranslation, enumLabel } from '../../../shared/i18n/index.js';
import { Button, Spinner, cn } from '../../../shared/ui/index.js';

/** Poll for at most two minutes (T-1913 D3), then tell the user to look in History. */
const POLL_LIMIT_MS = 120_000;
const ACCEPT = '.json,.xlsx,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export interface UploadGstr2bPanelProps {
  /** An upload already in flight or failed for this month (found by the page after a reload). */
  resumeUpload?: Gst2bUploadView | undefined;
  /** Called once when the upload becomes ready. The page switches the month if the file's differs. */
  onReady: (upload: Gst2bUploadView) => void;
  className?: string;
}

type ClientProblem = 'type' | 'size';

function clientCheck(file: File): ClientProblem | null {
  const name = file.name.toLowerCase();
  if (name.endsWith('.json')) return file.size > GST_2B_JSON_MAX_BYTES ? 'size' : null;
  if (name.endsWith('.xlsx')) return file.size > GST_2B_XLSX_MAX_BYTES ? 'size' : null;
  return 'type';
}

/** The text of a worker error code on a failed upload, from the shared `errors:` keys. */
function failureText(code: string | null): string {
  if (!code) return i18n.t('errors:client.unknown');
  return i18n.t(`errors:reason.${code}`, { defaultValue: i18n.t('errors:client.unknown') });
}

/**
 * Drag-and-drop or pick a GSTR-2B file, then watch it go Queued, Reading, Ready (T-1913 D3). The month comes from the file.
 * Upload and retry need `gst.create`; without it the zone is not offered at all (fail closed).
 */
export function UploadGstr2bPanel({ resumeUpload, onReady, className }: UploadGstr2bPanelProps) {
  const { t } = useGstTranslation();
  const canCreate = usePermission('gst.create');
  const queryClient = useQueryClient();
  const companyKey = useCompanyKey();
  const upload = useUploadGstr2b();
  const retry = useRetryGst2bUpload();
  const [uploadId, setUploadId] = useState<string | null>(resumeUpload?.id ?? null);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [problem, setProblem] = useState<ClientProblem | null>(null);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [timedOut, setTimedOut] = useState(false);
  const notified = useRef<string | null>(null);

  useEffect(() => {
    if (resumeUpload && resumeUpload.id !== dismissed) setUploadId((current) => current ?? resumeUpload.id);
  }, [resumeUpload, dismissed]);

  const current = useGst2bUpload(timedOut ? null : uploadId);
  const view = current.data ?? (resumeUpload && resumeUpload.id === uploadId ? resumeUpload : undefined);
  const inFlight = view?.status === 'queued' || view?.status === 'processing';

  useEffect(() => {
    if (!inFlight) return undefined;
    const timer = window.setTimeout(() => setTimedOut(true), POLL_LIMIT_MS);
    return () => window.clearTimeout(timer);
  }, [inFlight, uploadId]);

  useEffect(() => {
    if (view?.status === 'ready' && notified.current !== view.id) {
      notified.current = view.id;
      void queryClient.invalidateQueries({ queryKey: gstKeys.company(companyKey) });
      onReady(view);
    }
  }, [view, onReady, queryClient, companyKey]);

  if (!canCreate) return null;

  function reset() {
    setDismissed(uploadId);
    setUploadId(null);
    setTimedOut(false);
    setProblem(null);
    setRequestError(null);
    notified.current = null;
  }

  async function send(file: File) {
    setRequestError(null);
    const bad = clientCheck(file);
    setProblem(bad);
    if (bad) return;
    try {
      const created = await upload.mutateAsync(file);
      setTimedOut(false);
      setUploadId(created.id);
    } catch (error) {
      setRequestError(translateApiError(error));
    }
  }

  async function retryUpload() {
    if (!view) return;
    setRequestError(null);
    try {
      const again = await retry.mutateAsync(view.id);
      setTimedOut(false);
      notified.current = null;
      setUploadId(again.id);
    } catch (error) {
      setRequestError(translateApiError(error));
    }
  }

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    const dropped = event.dataTransfer.files?.[0];
    if (dropped) void send(dropped);
  }

  const busy = upload.isPending;

  // A file is being processed, failed, or has just become ready.
  if (busy || (uploadId !== null && view)) {
    const status = view?.status;
    return (
      <div className={cn('flex flex-col gap-3 rounded-lg border border-border bg-surface p-4', className)} aria-live="polite">
        {busy || inFlight ? (
          <>
            <div className="flex items-center gap-2 text-sm font-medium text-text">
              <Spinner className="size-4" />
              {busy ? t('gst:itc.upload.sending') : t(`gst:itc.upload.progress.${status === 'processing' ? 'processing' : 'queued'}`)}
            </div>
            <div
              role="progressbar"
              aria-label={t('gst:itc.upload.progressLabel')}
              aria-valuetext={busy ? t('gst:itc.upload.sending') : enumLabel(t, 'gst2bUploadStatus', status ?? 'queued')}
              className="h-2 overflow-hidden rounded-full bg-surface-muted"
            >
              <div className={cn('h-full rounded-full bg-primary motion-safe:animate-pulse', busy ? 'w-1/4' : status === 'processing' ? 'w-3/4' : 'w-1/2')} />
            </div>
            {view ? <p className="truncate text-xs text-text-muted">{view.fileName}</p> : null}
          </>
        ) : status === 'failed' ? (
          <>
            <div role="alert" className="flex items-start gap-2 rounded-md border border-danger bg-danger-subtle p-3 text-sm text-danger">
              <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <span>{failureText(view?.errorCode ?? null)}</span>
            </div>
            {requestError ? <p className="text-sm text-danger">{requestError}</p> : null}
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" onClick={() => void retryUpload()} disabled={retry.isPending}>
                {t('gst:itc.upload.retry')}
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={reset}>
                {t('gst:itc.upload.another')}
              </Button>
            </div>
          </>
        ) : (
          <div className="flex items-center gap-2 text-sm font-medium text-success">
            <CheckCircle2 aria-hidden="true" className="size-4" />
            {t('gst:itc.upload.ready', { name: view?.fileName ?? '' })}
          </div>
        )}
      </div>
    );
  }

  if (timedOut) {
    return (
      <div className={cn('flex flex-col gap-3 rounded-lg border border-border bg-surface p-4', className)}>
        <p className="text-sm text-text">{t('gst:itc.upload.timedOut')}</p>
        <Button type="button" size="sm" variant="outline" className="self-start" onClick={reset}>
          {t('gst:itc.upload.another')}
        </Button>
      </div>
    );
  }

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <label
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cn(
          'flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-4 py-8 text-center transition-colors focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-background',
          dragging ? 'border-primary bg-primary-subtle' : problem || requestError ? 'border-danger bg-danger-subtle' : 'border-border-strong bg-surface-muted hover:bg-primary-subtle',
        )}
      >
        <span aria-hidden="true" className="flex size-12 items-center justify-center rounded-full bg-surface text-primary shadow-card">
          {dragging ? <FileJson className="size-6" /> : <UploadCloud className="size-6" />}
        </span>
        <span className="text-base font-medium text-text">{t('gst:itc.upload.dropTitle')}</span>
        <span className="text-sm text-text-muted">{t('gst:itc.upload.dropHint', { jsonMb: 25, xlsxMb: 10 })}</span>
        <input
          type="file"
          accept={ACCEPT}
          aria-label={t('gst:itc.upload.pick')}
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void send(file);
          }}
        />
      </label>
      {problem ? (
        <p role="alert" className="text-sm text-danger">
          {problem === 'type' ? t('gst:itc.upload.badType') : t('gst:itc.upload.tooLarge', { jsonMb: 25, xlsxMb: 10 })}
        </p>
      ) : null}
      {requestError ? (
        <p role="alert" className="text-sm text-danger">
          {requestError}
        </p>
      ) : null}
    </div>
  );
}
