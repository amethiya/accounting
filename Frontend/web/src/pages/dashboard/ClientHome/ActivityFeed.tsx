import type { ClientActivityItem } from '@books/shared';
import { Ban, CheckCircle2, MessageSquare, Pencil, Undo2 } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';

import { requestRoute } from '../../../entities/client-request/index.js';
import { reviewDocumentRoute } from '../../../entities/review-item/index.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { formatDateTime } from '../../../shared/lib/dates.js';
import { formatRelative } from '../../../shared/lib/relativeTime.js';
import { EmptyState, SectionCard, cn } from '../../../shared/ui/index.js';

interface Look {
  icon: LucideIcon;
  tone: string;
}

const REVIEW_LOOK: Record<string, Look> = {
  approved: { icon: CheckCircle2, tone: 'bg-success-subtle text-success' },
  returned: { icon: Undo2, tone: 'bg-warning-subtle text-warning' },
  reviewer_edited: { icon: Pencil, tone: 'bg-info-subtle text-info' },
  voided: { icon: Ban, tone: 'bg-surface-muted text-text-muted' },
};
const REQUEST_LOOK: Look = { icon: MessageSquare, tone: 'bg-primary-subtle text-primary' };

const ACTOR_TOKEN = '\u0001';
const TARGET_TOKEN = '\u0002';

/** Where an activity target opens; a document type without a page of its own is shown as plain text. */
function targetRoute(item: ClientActivityItem): string | null {
  return item.target.kind === 'request' ? requestRoute(item.target.id) : reviewDocumentRoute(item.target.documentType ?? '', item.target.id);
}

const LINK_CLASS = 'rounded-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

function ActivityRow({ item }: { item: ClientActivityItem }) {
  const { t, i18n } = useAppTranslation('dashboard');
  const look = item.source === 'review' ? (REVIEW_LOOK[item.event] ?? REVIEW_LOOK.voided) : REQUEST_LOOK;
  const Icon = (look ?? REQUEST_LOOK).icon;
  // The sentence comes from i18n with two markers, so word order stays the translator's; the actor and the target are then set as elements.
  const sentence = t(`client.activity.${item.source}.${item.event}` as never, { actor: ACTOR_TOKEN, target: TARGET_TOKEN, defaultValue: '' }) as string;
  const route = targetRoute(item);
  const parts = sentence.split(new RegExp(`(${ACTOR_TOKEN}|${TARGET_TOKEN})`));
  return (
    <li className="flex gap-3 px-4 py-3">
      <span aria-hidden="true" className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-full', (look ?? REQUEST_LOOK).tone)}>
        <Icon className="h-4 w-4" />
      </span>
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="break-words text-sm text-text">
          {parts.map((part, index) =>
            part === ACTOR_TOKEN ? (
              <span key={index} className="font-medium">
                {item.actor.name}
              </span>
            ) : part === TARGET_TOKEN ? (
              route ? (
                <Link key={index} to={route} className={LINK_CLASS}>
                  {item.target.label}
                </Link>
              ) : (
                <span key={index} className="font-medium">
                  {item.target.label}
                </span>
              )
            ) : (
              <span key={index}>{part}</span>
            ),
          )}
        </p>
        <p className="text-xs tabular-nums text-text-muted" title={formatDateTime(item.at)}>
          {formatRelative(item.at, i18n.language)}
        </p>
      </div>
    </li>
  );
}

/** What the accountant did recently, newest first, never internal notes (T-1814 D4; the server already filters). */
export function ActivityFeed({ items }: { items: ClientActivityItem[] }) {
  const { t } = useAppTranslation('dashboard');
  return (
    <SectionCard className="h-full" title={t('client.activity.title')} description={t('client.activity.description')} bodyClassName="p-0">
      {items.length === 0 ? (
        <EmptyState variant="inline" icon={MessageSquare} title={t('client.activity.empty')} />
      ) : (
        <ol aria-label={t('client.activity.listLabel')} className="flex flex-col divide-y divide-border">
          {items.slice(0, 15).map((item, index) => (
            <ActivityRow key={`${item.at}:${item.target.id}:${item.event}:${index}`} item={item} />
          ))}
        </ol>
      )}
    </SectionCard>
  );
}
