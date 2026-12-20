import { CLIENT_REQUEST_FILE_REMOVE_WINDOW_HOURS } from '@books/shared';
import type { ClientRequestMessageView, ClientRequestSide, ClientRequestStatus } from '@books/shared';
import { Lock } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { RequestFileChip } from './RequestFileChip.js';
import { useRequestSide } from '../../../entities/client-request/index.js';
import { RemoveRequestFileDialog } from '../../../features/transition-client-request/index.js';
import { useRequestsTranslation } from '../../../shared/i18n/index.js';
import { formatDate, formatDateTime } from '../../../shared/lib/dates.js';
import { useSessionStore } from '../../../shared/model/session.store.js';

const DEFAULT_EVENT = 'raised' as const;

const initialsOf = (name: string): string => {
  const parts = name.replace(/\(.*?\)/g, ' ').split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
  const letters = parts.length > 1 ? [parts[0]?.[0], parts[parts.length - 1]?.[0]] : [parts[0]?.[0], parts[0]?.[1]];
  return letters.filter(Boolean).join('').toUpperCase();
};

export interface ClientRequestThreadProps {
  requestId: string;
  status: ClientRequestStatus;
  messages: readonly ClientRequestMessageView[];
  companyId?: string | undefined;
}

function Avatar({ name, side }: { name: string; side: ClientRequestSide }) {
  return (
    <span
      aria-hidden="true"
      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${side === 'practice' ? 'bg-primary-subtle text-primary' : 'bg-surface-muted text-text-muted'}`}
    >
      {initialsOf(name)}
    </span>
  );
}

/**
 * The conversation (T-1811 D5): messages as cards, the viewer's own side aligned right on wide screens, system lines for
 * raised / resolved / cancelled / reopened, internal notes (practice only) unmistakable, files as chips. A polite live
 * region announces messages that arrive after the first load.
 */
export function ClientRequestThread({ requestId, status, messages, companyId }: ClientRequestThreadProps) {
  const { t } = useRequestsTranslation();
  const viewerSide = useRequestSide();
  const userId = useSessionStore((state) => state.user?.id ?? null);
  const [removing, setRemoving] = useState<{ id: string; fileName: string } | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const seen = useRef<number | null>(null);

  useEffect(() => {
    if (seen.current !== null && messages.length > seen.current) endRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    seen.current = messages.length;
  }, [messages.length]);

  const windowMs = CLIENT_REQUEST_FILE_REMOVE_WINDOW_HOURS * 3_600_000;

  return (
    <section aria-label={t('requests:thread.label')} className="flex flex-col gap-4">
      <ul className="flex flex-col gap-4" aria-live="polite" data-testid="request-thread">
        {messages.map((message) => {
          if (message.kind === 'event') {
            const verb = message.event ?? DEFAULT_EVENT;
            return (
              <li key={message.id} className="flex flex-col items-center gap-1 text-center text-xs text-text-muted">
                <span>
                  {t(`requests:thread.event.${verb}`, { name: message.author.name })} · {formatDate(message.at)}
                </span>
                {message.body ? <span className="max-w-prose rounded-md bg-surface-muted px-3 py-1.5 text-sm text-text">{message.body}</span> : null}
              </li>
            );
          }
          const mine = message.side === viewerSide;
          const internal = message.visibility === 'internal';
          return (
            <li key={message.id} className={`flex gap-3 ${mine ? 'md:flex-row-reverse' : ''}`} data-testid={internal ? 'request-message-internal' : 'request-message'}>
              <Avatar name={message.author.name} side={message.side} />
              <div
                className={`flex min-w-0 max-w-[48rem] flex-1 flex-col gap-2 rounded-lg border p-3 shadow-card md:flex-none md:basis-[36rem] ${
                  internal ? 'border-warning bg-warning-subtle' : mine ? 'border-primary bg-primary-subtle' : 'border-border bg-surface'
                }`}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <span className="font-medium text-text">{message.author.name}</span>
                  <time dateTime={message.at} className="text-xs tabular-nums text-text-muted">
                    {formatDateTime(message.at)}
                  </time>
                </div>
                {internal ? (
                  <p className="flex items-center gap-1.5 text-xs font-medium text-warning">
                    <Lock aria-hidden="true" className="h-3.5 w-3.5" />
                    {t('requests:thread.internalNote')}
                  </p>
                ) : null}
                {message.body ? <p className="whitespace-pre-wrap break-words text-base text-text">{message.body}</p> : null}
                {message.files.length > 0 ? (
                  <ul className="flex flex-wrap gap-2" aria-label={t('requests:thread.files')}>
                    {message.files.map((file) => {
                      const removable =
                        status === 'open' &&
                        !file.removed &&
                        file.uploadedBy.kind === 'person' &&
                        file.uploadedBy.id === userId &&
                        Date.now() - Date.parse(file.createdAt) < windowMs;
                      return (
                        <RequestFileChip
                          key={file.id}
                          requestId={requestId}
                          file={file}
                          companyId={companyId}
                          onRemove={removable ? () => setRemoving({ id: file.id, fileName: file.fileName }) : undefined}
                        />
                      );
                    })}
                  </ul>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      <div ref={endRef} />
      <RemoveRequestFileDialog requestId={requestId} file={removing} companyId={companyId} onOpenChange={(open) => !open && setRemoving(null)} />
    </section>
  );
}
