import { useMutation } from '@tanstack/react-query';
import { Camera, Paperclip, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import type { ChangeEvent, DragEvent } from 'react';

import {
  ATTACHMENT_ACCEPT,
  ATTACHMENT_MAX_BYTES,
  ATTACHMENT_MAX_FILES,
  ATTACHMENT_MAX_MB,
  isAcceptedAttachmentType,
  useInvalidatePurchase,
} from '../../../entities/purchase-document/index.js';
import { uploadPurchaseAttachment } from '../../../shared/api/purchase.js';
import { translateApiError, usePurchaseTranslation } from '../../../shared/i18n/index.js';
import { Button, Can, toast, useMediaQuery } from '../../../shared/ui/index.js';

export interface UploadPurchaseAttachmentProps {
  documentId: string;
  /** The review screen's client; the session's active company otherwise. Never typed in. */
  companyId?: string | undefined;
  /** How many live attachments the document already has (for the instant five-file check). */
  existingCount: number;
  /** Called after each file lands, so the list can refresh. */
  onUploaded?: (() => void) | undefined;
}

interface Progress {
  name: string;
  current: number;
  total: number;
}

/**
 * Drop zone, "Choose files" and (on touch devices) "Take photo" for a purchase document (`purchase.edit`). One request per
 * file, in order. Type, size and count are checked first so the answer is instant and translated; the server re-checks
 * everything and its error reasons render through `errors:<CODE>`.
 */
export function UploadPurchaseAttachment({ documentId, companyId, existingCount, onUploaded }: UploadPurchaseAttachmentProps) {
  const { t } = usePurchaseTranslation();
  const invalidate = useInvalidatePurchase(companyId);
  const touch = useMediaQuery('(pointer: coarse)');
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const mutation = useMutation({ mutationFn: (file: File) => uploadPurchaseAttachment(documentId, file, companyId) });
  const busy = progress !== null;

  async function handleFiles(list: FileList | File[]) {
    const files = Array.from(list);
    if (files.length === 0 || busy) return;
    const messages: string[] = [];
    const accepted: File[] = [];
    for (const file of files) {
      if (!isAcceptedAttachmentType(file.type)) {
        messages.push(t('purchase:attachments.error.type', { name: file.name }));
      } else if (file.size > ATTACHMENT_MAX_BYTES) {
        messages.push(t('purchase:attachments.error.tooLarge', { name: file.name, maxMb: ATTACHMENT_MAX_MB }));
      } else if (existingCount + accepted.length >= ATTACHMENT_MAX_FILES) {
        messages.push(t('purchase:attachments.error.limit', { name: file.name, max: ATTACHMENT_MAX_FILES }));
      } else {
        accepted.push(file);
      }
    }
    let uploaded = 0;
    for (const [index, file] of accepted.entries()) {
      setProgress({ name: file.name, current: index + 1, total: accepted.length });
      try {
        await mutation.mutateAsync(file);
        uploaded += 1;
        onUploaded?.();
      } catch (error) {
        messages.push(t('purchase:attachments.error.failed', { name: file.name, reason: translateApiError(error) }));
      }
    }
    setProgress(null);
    setProblems(messages);
    if (uploaded > 0) {
      toast({ tone: 'success', title: t('purchase:attachments.upload.done', { count: uploaded }) });
      void invalidate();
    }
  }

  function onPick(event: ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files;
    if (picked) void handleFiles(picked);
    // Clear, so choosing the same file again still fires `change`.
    event.target.value = '';
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    void handleFiles(event.dataTransfer.files);
  }

  return (
    <Can permission="purchase.edit">
      <div className="flex flex-col gap-2">
        <div
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          aria-label={t('purchase:attachments.upload.zone')}
          className={`flex flex-col items-center gap-2 rounded-lg border-2 border-dashed p-5 text-center transition-colors ${dragging ? 'border-primary bg-primary-subtle' : 'border-border-strong bg-surface-muted'}`}
        >
          <span aria-hidden="true" className="flex h-10 w-10 items-center justify-center rounded-full bg-primary-subtle text-primary">
            <Upload className="h-5 w-5" />
          </span>
          <p className="text-sm font-medium text-text">{t('purchase:attachments.upload.dropTitle')}</p>
          <p className="text-xs text-text-muted">{t('purchase:attachments.upload.dropHint', { maxMb: ATTACHMENT_MAX_MB, max: ATTACHMENT_MAX_FILES })}</p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => fileInput.current?.click()}>
              <Paperclip aria-hidden="true" className="h-4 w-4" />
              {t('purchase:attachments.upload.choose')}
            </Button>
            {touch ? (
              <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => cameraInput.current?.click()}>
                <Camera aria-hidden="true" className="h-4 w-4" />
                {t('purchase:attachments.upload.takePhoto')}
              </Button>
            ) : null}
          </div>
          <input ref={fileInput} type="file" multiple accept={ATTACHMENT_ACCEPT} onChange={onPick} className="sr-only" tabIndex={-1} aria-label={t('purchase:attachments.upload.choose')} data-testid="purchase-attachment-input" />
          <input ref={cameraInput} type="file" accept="image/*" capture="environment" onChange={onPick} className="sr-only" tabIndex={-1} aria-label={t('purchase:attachments.upload.takePhoto')} data-testid="purchase-attachment-camera" />
        </div>
        {progress ? (
          <div className="flex flex-col gap-1" role="status">
            <p className="text-xs text-text-muted">{t('purchase:attachments.upload.uploading', { name: progress.name, current: progress.current, total: progress.total })}</p>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted" aria-hidden="true">
              <div className="h-full animate-pulse bg-primary" style={{ width: `${Math.round(((progress.current - 1) / progress.total) * 100) + Math.round(50 / progress.total)}%` }} />
            </div>
          </div>
        ) : null}
        {problems.length > 0 ? (
          <ul role="alert" className="flex flex-col gap-0.5 text-xs text-danger">
            {problems.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        ) : null}
      </div>
    </Can>
  );
}
