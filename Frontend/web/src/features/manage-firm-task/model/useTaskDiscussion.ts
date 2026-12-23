import type { TaskDiscussionView } from '@books/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useInvalidateTasks, useTaskFirmId } from '../../../entities/firm-task/index.js';
import { getTaskDiscussion, practiceTaskKeys } from '../../../shared/api/practice-tasks.js';

/** One change to a task's steps or comments, given the firm. */
export type DiscussionChange = (firmId: string) => Promise<TaskDiscussionView>;

/** The steps and comments of one task, and one way to change any of them. Each change answers with the fresh list. */
export function useTaskDiscussion(taskId: string) {
  const firmId = useTaskFirmId();
  const queryClient = useQueryClient();
  const invalidate = useInvalidateTasks();
  const queryKey = practiceTaskKeys.discussion(firmId ?? '', taskId);
  const query = useQuery({ queryKey, queryFn: ({ signal }) => getTaskDiscussion(firmId as string, taskId, signal), enabled: firmId !== null, staleTime: 0, retry: false });
  const change = useMutation({
    mutationFn: (run: DiscussionChange) => run(firmId ?? ''),
    onSuccess: (fresh) => queryClient.setQueryData(queryKey, fresh),
    // The lists show how many steps are done; a failure means this copy was old.
    onSettled: () => invalidate(),
  });
  return { query, change };
}
