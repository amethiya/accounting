import { REVIEW_COMMENT_MAX } from '@books/shared';
import type { ReviewCommentVisibility } from '@books/shared';
import { useId, useState } from 'react';

import { translateApiError, useReviewTranslation } from '../../../shared/i18n/index.js';
import { Alert, Button, Checkbox, Label, Textarea } from '../../../shared/ui/index.js';
import { usePostReviewComment } from '../model/usePostReviewComment.js';

export interface CommentComposerProps {
  itemId: string;
  /** Reply to this top-level comment; omitted for a new top-level comment. */
  parentId?: string | undefined;
  /** The "Internal note" toggle is offered only to firm users (`capabilities.canCommentInternal`). */
  canCommentInternal: boolean;
  /** A reply to an internal note is internal too. */
  forceInternal?: boolean | undefined;
  onPosted?: (() => void) | undefined;
  onCancel?: (() => void) | undefined;
  autoFocus?: boolean | undefined;
}

/** Writes a comment: up to 2,000 characters with a counter, and the practice-only toggle where allowed. */
export function CommentComposer({ itemId, parentId, canCommentInternal, forceInternal = false, onPosted, onCancel, autoFocus }: CommentComposerProps) {
  const { t } = useReviewTranslation();
  const fieldId = useId();
  const [body, setBody] = useState('');
  const [internal, setInternal] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mutation = usePostReviewComment(itemId);
  const trimmed = body.trim();
  const visibility: ReviewCommentVisibility = canCommentInternal && (internal || forceInternal) ? 'internal' : 'shared';

  async function post() {
    if (!trimmed || mutation.isPending) return;
    setError(null);
    try {
      await mutation.mutateAsync({ body: trimmed, visibility, ...(parentId ? { parentId } : {}) });
      setBody('');
      setInternal(false);
      onPosted?.();
    } catch (e) {
      setError(translateApiError(e));
    }
  }

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void post();
      }}
    >
      {error ? <Alert tone="danger" title={error} /> : null}
      <Label htmlFor={fieldId} className={parentId ? 'sr-only' : undefined}>
        {parentId ? t('review:comments.replyLabel') : t('review:comments.newLabel')}
      </Label>
      <Textarea
        id={fieldId}
        value={body}
        rows={parentId ? 2 : 3}
        maxLength={REVIEW_COMMENT_MAX}
        autoFocus={autoFocus}
        // The review screen's `c` shortcut focuses the new-comment box by this hook (T-1102 D7).
        {...(parentId ? {} : { 'data-review-comment-input': '' })}
        placeholder={t('review:comments.placeholder')}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            void post();
          }
        }}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          {canCommentInternal && !forceInternal ? (
            <Checkbox label={t('review:comments.internalToggle')} checked={internal} onChange={(e) => setInternal(e.target.checked)} />
          ) : null}
          <span className="text-xs tabular-nums text-text-subtle" aria-live="off">
            {t('review:comments.counter', { used: body.length, max: REVIEW_COMMENT_MAX })}
          </span>
        </div>
        <div className="flex gap-2">
          {onCancel ? (
            <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
              {t('common:actions.cancel')}
            </Button>
          ) : null}
          <Button type="submit" size="sm" loading={mutation.isPending} disabled={!trimmed}>
            {parentId ? t('review:comments.postReply') : t('review:comments.post')}
          </Button>
        </div>
      </div>
    </form>
  );
}
