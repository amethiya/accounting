import type { CreateTaskBody, TaskView, UpdateTaskBody } from '@books/shared';
import { useMutation } from '@tanstack/react-query';

import { useInvalidateTasks, useTaskFirmId } from '../../../entities/firm-task/index.js';
import { createTask, deleteTask, updateTask } from '../../../shared/api/practice-tasks.js';

export type TaskPatch = Omit<UpdateTaskBody, 'expectedVersion'>;

/** The three task writes. A failure refetches too: a version conflict means the screen is showing an old copy. */
export function useTaskMutations() {
  const firmId = useTaskFirmId() ?? '';
  const invalidate = useInvalidateTasks();
  const onSettled = () => invalidate();
  const create = useMutation({ mutationFn: (body: CreateTaskBody) => createTask(firmId, body), onSettled });
  const update = useMutation({
    mutationFn: ({ task, patch }: { task: Pick<TaskView, 'id' | 'version'>; patch: TaskPatch }) => updateTask(firmId, task.id, { ...patch, expectedVersion: task.version }),
    onSettled,
  });
  const remove = useMutation({ mutationFn: (id: string) => deleteTask(firmId, id), onSettled });
  return { create, update, remove };
}
