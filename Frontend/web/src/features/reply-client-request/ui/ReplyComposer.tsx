import {
  CLIENT_REQUEST_BODY_MAX,
  CLIENT_REQUEST_FILES_PER_MESSAGE,
  CLIENT_REQUEST_FILE_MAX_BYTES,
  CLIENT_REQUEST_FILE_TYPES,
} from '@books/shared';
import type { ClientRequestCapabilities, ClientRequestStatus } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { FileSpreadsheet, FileText, Image as ImageIcon, Lock, Paperclip, Send, UploadCloud, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { DragEvent } from 'react';

import { useInvalidateClientRequests } from '../../../entities/client-request/index.js';
import { postClientRequestFiles, postClientRequestMessage } from '../../../shared/api/client-requests.js';
import { translateApiError, useRequestsTranslation } from '../../../shared/i18n/index.js';
import { splitFileSize } from '../../../shared/lib/file-size.js';
import { Alert, Button, Checkbox, Textarea, toast } from '../../../shared/ui/index.js';

export interface ReplyComposerProps {
  requestId: string;
  status: ClientRequestStatus;
  capabilities: ClientRequestCapabilities;
  /** A client the practice works inside (T-1813); omitted for the session's own company. */
  companyId?: string | undefined;
  /** Called after a successful send, for a screen that wants to scroll to the new message. */
  onSent?: (() => void) | undefined;
}

const MAX_MB = CLIENT_REQUEST_FILE_MAX_BYTES / (1024 * 1024);
const draftKey = (id: string) => `client-request-draft:${id}`;

function readDraft(id: string): string {
  try {
    return window.sessionStorage.getItem(draftKey(id)) ?? '';
  } catch {
    return '';
  }
}
function writeDraft(id: string, text: string): void {
  try {
    if (text) window.sessionStorage.setItem(draftKey(id), text);
    else window.sessionStorage.removeItem(draftKey(id));
  } catch {
    // Storage may be blocked (private window); the draft is a convenience only.
  }
}

const extensionOf = (name: string): string => {
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.slice(dot).toLowerCase();
};

function FileIcon({ name }: { name: string }) {
  const ext = extensionOf(name);
  if (['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) return <ImageIcon aria-hidden="true" className="h-4 w-4 shrink-0 text-text-muted" />;
  if (['.xlsx', '.xls', '.csv'].includes(ext)) return <FileSpreadsheet aria-hidden="true" className="h-4 w-4 shrink-0 text-text-muted" />;
  return <FileText aria-hidden="true" className="h-4 w-4 shrink-0 text-text-muted" />;
}

/**
 * One composer for text and files (T-1811 D6, T-1802 D1): a reply, or on the practice side an internal note the client
 * never sees. Files are checked here for type, size and count so the person learns at once; the server's answer
 * stays the source of truth. The unsent text is kept per request for the session.
 */
export function ReplyComposer({ requestId, status, capabilities, companyId, onSent }: ReplyComposerProps) {
  const { t } = useRequestsTranslation();
  const invalidate = useInvalidateClientRequests(companyId);
  const fieldId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(() => readDraft(requestId));
  const [files, setFiles] = useState<File[]>([]);
  const [internal, setInternal] = useState(false);
  const [fileProblem, setFileProblem] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  // A different request gets its own draft and a clean file list.
  useEffect(() => {
    setText(readDraft(requestId));
    setFiles([]);
    setInternal(false);
    setFileProblem(null);
    setError(null);
  }, [requestId]);

  const send = useMutation({
    mutationFn: async () => {
      const visibility = internal && capabilities.canReplyInternal ? 'internal' : 'shared';
      if (files.length > 0) return postClientRequestFiles(requestId, { body: text, visibility, files }, companyId);
      return postClientRequestMessage(requestId, { body: text.trim(), visibility }, companyId);
    },
  });
  const busy = send.isPending;

  if (!capabilities.canReply) {
    if (status === 'open') return null; // read-only access: no composer at all
    return (
      <div className="rounded-lg border border-border bg-surface-muted px-4 py-3 text-sm text-text-muted" role="note">
        {status === 'resolved' ? t('requests:composer.closedResolved') : t('requests:composer.closedCancelled')}
      </div>
    );
  }

  function addFiles(picked: File[]) {
    setFileProblem(null);
    const next = [...files];
    for (const file of picked) {
      const ext = extensionOf(file.name);
      if (!(CLIENT_REQUEST_FILE_TYPES.extensions as readonly string[]).includes(ext)) {
        setFileProblem(t('requests:composer.fileType', { name: file.name }));
        continue;
      }
      if (file.size > CLIENT_REQUEST_FILE_MAX_BYTES) {
        setFileProblem(t('requests:composer.fileTooLarge', { name: file.name, max: MAX_MB }));
        continue;
      }
      if (file.size === 0) {
        setFileProblem(t('requests:composer.fileEmpty', { name: file.name }));
        continue;
      }
      if (next.length >= CLIENT_REQUEST_FILES_PER_MESSAGE) {
        setFileProblem(t('requests:composer.fileCount', { max: CLIENT_REQUEST_FILES_PER_MESSAGE }));
        break;
      }
      if (next.some((f) => f.name === file.name && f.size === file.size)) continue;
      next.push(file);
    }
    setFiles(next);
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (busy) return;
    addFiles([...event.dataTransfer.files]);
  }

  const canSend = (text.trim() !== '' || files.length > 0) && !busy && text.length <= CLIENT_REQUEST_BODY_MAX;

  async function submit() {
    if (!canSend) return;
    setError(null);
    try {
      await send.mutateAsync();
    } catch (e) {
      setError(translateApiError(e));
      return;
    }
    writeDraft(requestId, '');
    setText('');
    setFiles([]);
    setFileProblem(null);
    setInternal(false);
    toast({ tone: 'success', title: internal ? t('requests:composer.noteSent') : t('requests:composer.sent') });
    await invalidate();
    onSent?.();
  }

  const placeholder = internal ? t('requests:composer.notePlaceholder') : t('requests:composer.placeholder');

  return (
    <div
      className={`flex flex-col gap-3 rounded-lg border bg-surface p-3 shadow-card max-sm:sticky max-sm:bottom-0 max-sm:z-10 max-sm:rounded-b-none ${
        internal ? 'border-warning bg-warning-subtle' : dragging ? 'border-primary bg-primary-subtle' : 'border-border'
      }`}
      onDragOver={(e) => {
        if (busy) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      data-testid="request-composer"
    >
      {internal ? (
        <p className="flex items-center gap-1.5 text-sm font-medium text-warning">
          <Lock aria-hidden="true" className="h-4 w-4" />
          {t('requests:composer.internalBanner')}
        </p>
      ) : null}
      <label htmlFor={fieldId} className="sr-only">
        {internal ? t('requests:composer.noteLabel') : t('requests:composer.label')}
      </label>
      <Textarea
        id={fieldId}
        rows={3}
        value={text}
        maxLength={CLIENT_REQUEST_BODY_MAX}
        placeholder={placeholder}
        disabled={busy}
        onChange={(e) => {
          setText(e.target.value);
          writeDraft(requestId, e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            void submit();
          }
        }}
      />
      {dragging ? (
        <p className="flex items-center justify-center gap-2 rounded-md border border-dashed border-primary py-3 text-sm font-medium text-primary">
          <UploadCloud aria-hidden="true" className="h-4 w-4" />
          {t('requests:composer.dropHere')}
        </p>
      ) : null}
      {files.length > 0 ? (
        <ul className="flex flex-wrap gap-2" aria-label={t('requests:composer.attached')}>
          {files.map((file) => {
            const size = splitFileSize(file.size);
            return (
              <li key={`${file.name}-${file.size}`} className="inline-flex max-w-full items-center gap-2 rounded-md border border-border bg-surface px-2.5 py-1.5 text-sm">
                <FileIcon name={file.name} />
                <span className="min-w-0 max-w-[14rem] truncate font-medium text-text">{file.name}</span>
                <span className="shrink-0 text-xs tabular-nums text-text-muted">{t(`requests:file.size.${size.unit}`, { value: size.value })}</span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setFiles(files.filter((f) => f !== file))}
                  aria-label={t('requests:composer.removeFile', { name: file.name })}
                  className="rounded-sm p-0.5 text-text-muted hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X aria-hidden="true" className="h-3.5 w-3.5" />
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
      {fileProblem ? <Alert tone="danger" title={fileProblem} /> : null}
      {error ? <Alert tone="danger" title={error} /> : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3">
          {capabilities.canAttach ? (
            <>
              <input
                ref={inputRef}
                type="file"
                multiple
                hidden
                accept={CLIENT_REQUEST_FILE_TYPES.extensions.join(',')}
                data-testid="request-file-input"
                onChange={(e) => {
                  addFiles([...(e.target.files ?? [])]);
                  e.target.value = '';
                }}
              />
              <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => inputRef.current?.click()}>
                <Paperclip aria-hidden="true" className="h-4 w-4" />
                {t('requests:composer.attach')}
              </Button>
              <span className="hidden text-xs text-text-muted md:inline">{t('requests:composer.attachHint', { max: MAX_MB, count: CLIENT_REQUEST_FILES_PER_MESSAGE })}</span>
            </>
          ) : null}
          {capabilities.canReplyInternal ? (
            <Checkbox checked={internal} disabled={busy} onChange={(e) => setInternal(e.target.checked)} label={t('requests:composer.internalToggle')} />
          ) : null}
        </div>
        <div className="flex items-center gap-3">
          <span className={`text-xs tabular-nums ${text.length >= CLIENT_REQUEST_BODY_MAX ? 'text-danger' : 'text-text-muted'}`} aria-live="off">
            {t('requests:composer.counter', { count: text.length, max: CLIENT_REQUEST_BODY_MAX })}
          </span>
          <Button type="button" loading={busy} disabled={!canSend} onClick={() => void submit()}>
            <Send aria-hidden="true" className="h-4 w-4" />
            {busy ? t('requests:composer.sending') : internal ? t('requests:composer.sendNote') : t('requests:composer.send')}
          </Button>
        </div>
      </div>
    </div>
  );
}
