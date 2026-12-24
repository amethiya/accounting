import type { CreateReviewCommentBody, ReviewCommentView } from '@books/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { useReviewCompany } from '../../../entities/review-item/index.js';
import { postReviewComment, reviewKeys } from '../../../shared/api/review.js';
import { useSessionStore } from '../../../shared/model/session.store.js';

interface Context {
  previous: ReviewCommentView[] | undefined;
  tempId: string;
}

/**
 * Posts a comment (`POST /review/items/:id/comments`). The comment appears at once, marked as
 * the viewer's own, and is replaced by the server's copy on success or removed on failure
 * (T-1005 D4). Comments are append-only on the server, so nothing else can change underneath.
 */
export function usePostReviewComment(itemId: string) {
  const queryClient = useQueryClient();
  const { companyKey, companyId } = useReviewCompany();
  const user = useSessionStore((state) => state.user);
  const key = reviewKeys.comments(companyKey, itemId);

  return useMutation<ReviewCommentView, unknown, CreateReviewCommentBody, Context>({
    mutationFn: (body) => postReviewComment(itemId, body, companyId),
    onMutate: async (body) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<ReviewCommentView[]>(key);
      const tempId = `pending-${Date.now()}`;
      const optimistic: ReviewCommentView = {
        id: tempId,
        parentId: body.parentId ?? null,
        kind: 'comment',
        visibility: body.visibility,
        body: body.body,
        author: { kind: 'person', id: user?.id ?? tempId, name: user?.fullName ?? '' },
        at: new Date().toISOString(),
      };
      queryClient.setQueryData<ReviewCommentView[]>(key, [...(previous ?? []), optimistic]);
      return { previous, tempId };
    },
    onError: (_error, _body, context) => {
      if (context) queryClient.setQueryData(key, context.previous);
    },
    onSuccess: (created, _body, context) => {
      queryClient.setQueryData<ReviewCommentView[]>(key, (current) =>
        (current ?? []).map((c) => (c.id === context.tempId ? created : c)),
      );
    },
    onSettled: () => {
      // Reconcile with the server's thread, and refresh the comment count the status carries.
      void queryClient.invalidateQueries({ queryKey: key });
      void queryClient.invalidateQueries({ queryKey: ['review', companyKey, 'status'] });
    },
  });
}
