import type { CreateTaskRuleBody, UpdateTaskRuleBody } from '@books/shared';
import { useMutation } from '@tanstack/react-query';

import { useInvalidateTasks, useTaskFirmId } from '../../../entities/firm-task/index.js';
import { createTaskRule, deleteTaskRule, updateTaskRule } from '../../../shared/api/practice-tasks.js';

/** Writes for repeating work. Saving can create tasks, so every task screen refetches. */
export function useTaskRuleMutations() {
  const firmId = useTaskFirmId() ?? '';
  const invalidate = useInvalidateTasks();
  const onSettled = () => invalidate();
  const create = useMutation({ mutationFn: (body: CreateTaskRuleBody) => createTaskRule(firmId, body), onSettled });
  const update = useMutation({ mutationFn: ({ id, body }: { id: string; body: UpdateTaskRuleBody }) => updateTaskRule(firmId, id, body), onSettled });
  const remove = useMutation({ mutationFn: (id: string) => deleteTaskRule(firmId, id), onSettled });
  return { create, update, remove };
}
