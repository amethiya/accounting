import type { TaskListResponse, TaskView } from '@books/shared';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import type { InfiniteData } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

import { getTask, getTaskSummary, listTaskClients, listTaskPeople, listTaskRules, listTasks, practiceTaskKeys } from '../../../shared/api/practice-tasks.js';
import type { TaskClientsParams, TaskListParams } from '../../../shared/api/practice-tasks.js';
import { useSessionStore } from '../../../shared/model/session.store.js';

/** The firm the session is acting as (never typed in); null outside practice mode, which keeps every read below off. */
export function useTaskFirmId(): string | null {
  return useSessionStore((state) => {
    const context = state.actingContext ?? state.resolvedContext;
    return context?.kind === 'scope' && context.scopeType === 'ca_firm' ? context.scopeId : null;
  });
}

/** Tasks, offset-paged; "Load more" fetches the next page. */
export function useTasks(params: Omit<TaskListParams, 'page' | 'pageSize'>, pageSize = 50) {
  const firmId = useTaskFirmId();
  const query = useInfiniteQuery({
    queryKey: practiceTaskKeys.list(firmId ?? '', { ...params, pageSize }),
    queryFn: ({ pageParam, signal }) => listTasks(firmId as string, { ...params, page: pageParam, pageSize }, signal),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
    enabled: firmId !== null,
    staleTime: 0,
    retry: false,
  });
  // Someone else's change can move a row onto the next page while it loads, so a repeated id is dropped.
  const rows = useMemo<TaskView[]>(() => [...new Map((query.data?.pages.flatMap((p) => p.data) ?? []).map((task) => [task.id, task])).values()], [query.data]);
  return { ...query, rows, total: query.data?.pages[0]?.total ?? 0 };
}

/** One task. The copy already on screen in a list shows at once while the full read runs. */
export function useTask(id: string | null) {
  const firmId = useTaskFirmId();
  const queryClient = useQueryClient();
  return useQuery<TaskView>({
    queryKey: practiceTaskKeys.one(firmId ?? '', id ?? ''),
    queryFn: ({ signal }) => getTask(firmId as string, id as string, signal),
    enabled: firmId !== null && id !== null,
    staleTime: 0,
    placeholderData: () =>
      queryClient
        .getQueriesData<InfiniteData<TaskListResponse>>({ queryKey: [...practiceTaskKeys.all(firmId ?? ''), 'list'] })
        .flatMap(([, data]) => data?.pages.flatMap((p) => p.data) ?? [])
        .find((task) => task.id === id),
    // A newer copy replaces the open form, so it must not arrive just because the window was left and came back.
    refetchOnWindowFocus: false,
    retry: false,
  });
}

/** The four counts, and what this person may do on the task screens. */
export function useTaskSummary() {
  const firmId = useTaskFirmId();
  return useQuery({
    queryKey: practiceTaskKeys.summary(firmId ?? ''),
    queryFn: ({ signal }) => getTaskSummary(firmId as string, signal),
    enabled: firmId !== null,
    staleTime: 10_000,
    refetchOnWindowFocus: true,
    retry: false,
  });
}

export function useTaskPeople(companyId: string | null = null) {
  const firmId = useTaskFirmId();
  return useQuery({
    queryKey: practiceTaskKeys.people(firmId ?? '', companyId),
    queryFn: ({ signal }) => listTaskPeople(firmId as string, companyId, signal),
    enabled: firmId !== null,
    staleTime: 10_000,
    retry: false,
  });
}

export function useTaskClients(params: TaskClientsParams) {
  const firmId = useTaskFirmId();
  return useQuery({
    queryKey: practiceTaskKeys.clients(firmId ?? '', params),
    queryFn: ({ signal }) => listTaskClients(firmId as string, params, signal),
    enabled: firmId !== null,
    // Keep the old rows while a new filter loads, but only for the SAME firm.
    placeholderData: (previous, previousQuery) => (previousQuery?.queryKey[2] === firmId ? previous : undefined),
    staleTime: 0,
    retry: false,
  });
}

export function useTaskRules(enabled: boolean) {
  const firmId = useTaskFirmId();
  return useQuery({
    queryKey: practiceTaskKeys.rules(firmId ?? ''),
    queryFn: ({ signal }) => listTaskRules(firmId as string, signal),
    enabled: enabled && firmId !== null,
    staleTime: 0,
    retry: false,
  });
}

/** Refetches every task screen of this firm after a change. */
export function useInvalidateTasks(): () => Promise<void> {
  const firmId = useTaskFirmId();
  const queryClient = useQueryClient();
  return useCallback(() => queryClient.invalidateQueries({ queryKey: practiceTaskKeys.all(firmId ?? '') }), [queryClient, firmId]);
}
