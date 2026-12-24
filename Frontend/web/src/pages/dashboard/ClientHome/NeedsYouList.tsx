import { CheckCircle2, Undo2 } from 'lucide-react';
import { Link } from 'react-router-dom';

import type { NeedsYouItem } from './useClientHome.js';
import { RequestKindLabel, requestRoute } from '../../../entities/client-request/index.js';
import { reviewDocumentRoute } from '../../../entities/review-item/index.js';
import { enumLabel, useAppTranslation } from '../../../shared/i18n/index.js';
import { formatDate, formatDateTime } from '../../../shared/lib/dates.js';
import { formatRelative } from '../../../shared/lib/relativeTime.js';
import { Button, EmptyState, SectionCard, StatusChip } from '../../../shared/ui/index.js';

function ReturnedRow({ item }: { item: Extract<NeedsYouItem, { kind: 'returned' }> }) {
  const { t, i18n } = useAppTranslation(['dashboard', 'review', 'enums']);
  const { returned } = item;
  const route = reviewDocumentRoute(returned.documentType, returned.documentId) ?? '/submissions?tab=returned';
  return (
    <li className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Undo2 aria-hidden="true" className="h-4 w-4 shrink-0 text-warning" />
          <span className="font-medium text-text">
            {enumLabel(t, 'reviewDocumentType', returned.documentType as never)} {returned.label}
          </span>
          <StatusChip tone="warning">{enumLabel(t, 'reviewState', 'returned')}</StatusChip>
        </div>
        <p className="text-xs tabular-nums text-text-muted" title={formatDateTime(returned.returnedAt)}>
          {t('dashboard:client.needs.returnedAt', { when: formatRelative(returned.returnedAt, i18n.language) })}
        </p>
        <blockquote className="whitespace-pre-wrap break-words rounded-md border-l-2 border-warning bg-warning-subtle px-3 py-2 text-sm text-text">
          {returned.note ?? t('dashboard:client.needs.noNote')}
        </blockquote>
      </div>
      <Button asChild size="sm" className="self-start">
        <Link to={route}>{t('dashboard:client.needs.fix')}</Link>
      </Button>
    </li>
  );
}

function RequestRow({ item }: { item: Extract<NeedsYouItem, { kind: 'request' }> }) {
  const { t } = useAppTranslation('dashboard');
  const { request } = item;
  return (
    <li className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <RequestKindLabel kind={request.kind} />
          {request.overdue ? (
            <StatusChip tone="danger">{t('client.needs.overdue')}</StatusChip>
          ) : request.dueOn ? (
            <StatusChip tone="neutral">{t('client.needs.due', { date: formatDate(request.dueOn) })}</StatusChip>
          ) : null}
        </div>
        <p className="break-words font-medium text-text">{request.title}</p>
        <p className="text-xs tabular-nums text-text-muted">{request.ref}</p>
      </div>
      <Button asChild size="sm" variant="outline" className="self-start">
        <Link to={requestRoute(request.id)}>{t('client.needs.reply')}</Link>
      </Button>
    </li>
  );
}

export interface NeedsYouListProps {
  items: NeedsYouItem[];
  showSubmissions: boolean;
  showRequests: boolean;
}

/** The reason and the action together: returned documents with the accountant's note, and requests waiting on the client (T-1814 D3). */
export function NeedsYouList({ items, showSubmissions, showRequests }: NeedsYouListProps) {
  const { t } = useAppTranslation('dashboard');
  return (
    <SectionCard
      className="h-full"
      title={t('client.needs.title')}
      description={t('client.needs.description')}
      bodyClassName="p-0"
    >
      {items.length === 0 ? (
        <EmptyState
          variant="inline"
          icon={<CheckCircle2 aria-hidden="true" className="h-6 w-6 text-success" />}
          title={t('client.needs.empty.title')}
          description={t('client.needs.empty.body')}
        />
      ) : (
        <ul aria-label={t('client.needs.listLabel')} className="flex flex-col divide-y divide-border">
          {items.map((item) => (item.kind === 'returned' ? <ReturnedRow key={item.key} item={item} /> : <RequestRow key={item.key} item={item} />))}
        </ul>
      )}
      {showSubmissions || showRequests ? (
        <div className="flex flex-wrap gap-4 border-t border-border px-4 py-3 text-sm font-medium">
          {showSubmissions ? (
            <Link className="rounded-sm text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" to="/submissions">
              {t('client.needs.allSubmissions')}
            </Link>
          ) : null}
          {showRequests ? (
            <Link className="rounded-sm text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" to="/requests">
              {t('client.needs.allRequests')}
            </Link>
          ) : null}
        </div>
      ) : null}
    </SectionCard>
  );
}
