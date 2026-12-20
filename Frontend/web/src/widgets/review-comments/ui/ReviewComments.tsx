import type { ReviewCapabilities, ReviewCommentView } from '@books/shared';
import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';

import { ReviewActorName, useReviewComments } from '../../../entities/review-item/index.js';
import { CommentComposer } from '../../../features/post-review-comment/index.js';
import { useReviewTranslation } from '../../../shared/i18n/index.js';
import { formatDateTime } from '../../../shared/lib/dates.js';
import { ApiErrorState, Skeleton, cn } from '../../../shared/ui/index.js';

export interface ReviewCommentsProps {
  itemId: string;
  capabilities: Pick<ReviewCapabilities, 'canComment' | 'canCommentInternal'>;
}

function CommentBubble({ comment, children }: { comment: ReviewCommentView; children?: ReactNode }) {
  const { t } = useReviewTranslation();
  const internal = comment.visibility === 'internal';
  const rejection = comment.kind === 'rejection';
  const pending = comment.id.startsWith('pending-');
  return (
    <div
      className={cn(
        'flex animate-in fade-in flex-col gap-1 rounded-md border px-3 py-2 duration-base ease-enter',
        internal ? 'border-warning bg-warning-subtle' : rejection ? 'border-border-strong bg-surface-muted' : 'border-border bg-surface',
        pending && 'opacity-70',
      )}
      data-visibility={comment.visibility}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-xs text-text-muted">
        <ReviewActorName actor={comment.author} />
        <span className="tabular-nums">{pending ? t('review:comments.sending') : formatDateTime(comment.at)}</span>
      </div>
      {rejection ? <p className="text-xs font-medium text-warning">{t('review:comments.returnedWith')}</p> : null}
      {internal ? <p className="text-xs font-medium text-warning">{t('review:comments.internalLabel')}</p> : null}
      <p className="whitespace-pre-wrap break-words text-sm text-text">{comment.body}</p>
      {children}
    </div>
  );
}

/**
 * The comment thread of one document (T-1005 D4): oldest first, one reply level. Internal notes
 * and their toggle appear only when the server says the viewer is on the practice side
 * (`canCommentInternal`); the client side never receives them at all.
 */
export function ReviewComments({ itemId, capabilities }: ReviewCommentsProps) {
  const { t } = useReviewTranslation();
  const query = useReviewComments(itemId);
  const [replyTo, setReplyTo] = useState<string | null>(null);

  const { roots, replies } = useMemo(() => {
    const all = query.data ?? [];
    const byParent = new Map<string, ReviewCommentView[]>();
    for (const c of all) {
      if (c.parentId) byParent.set(c.parentId, [...(byParent.get(c.parentId) ?? []), c]);
    }
    return { roots: all.filter((c) => !c.parentId), replies: byParent };
  }, [query.data]);

  if (query.error) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('review:comments.what')} />;
  if (!query.data) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {roots.length === 0 ? (
        <p className="text-sm text-text-muted">{t('review:comments.empty')}</p>
      ) : (
        <ul className="flex flex-col gap-3" aria-label={t('review:comments.label')}>
          {roots.map((root) => (
            <li key={root.id} className="flex flex-col gap-2">
              <CommentBubble comment={root}>
                {capabilities.canComment && !root.id.startsWith('pending-') ? (
                  <button
                    type="button"
                    className="self-start rounded-sm text-xs font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={() => setReplyTo(replyTo === root.id ? null : root.id)}
                  >
                    {t('review:comments.reply')}
                  </button>
                ) : null}
              </CommentBubble>
              {(replies.get(root.id) ?? []).length > 0 || replyTo === root.id ? (
                <div className="ml-4 flex flex-col gap-2 border-l border-border pl-3">
                  {(replies.get(root.id) ?? []).map((reply) => (
                    <CommentBubble key={reply.id} comment={reply} />
                  ))}
                  {replyTo === root.id ? (
                    <CommentComposer
                      itemId={itemId}
                      parentId={root.id}
                      canCommentInternal={capabilities.canCommentInternal}
                      forceInternal={root.visibility === 'internal'}
                      autoFocus
                      onPosted={() => setReplyTo(null)}
                      onCancel={() => setReplyTo(null)}
                    />
                  ) : null}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {capabilities.canComment ? (
        <CommentComposer itemId={itemId} canCommentInternal={capabilities.canCommentInternal} />
      ) : (
        <p className="text-sm text-text-muted">{t('review:comments.readOnly')}</p>
      )}
    </div>
  );
}
