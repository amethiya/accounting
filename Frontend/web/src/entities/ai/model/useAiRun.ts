import type { AiFeature, AiProblem, AiRun, AiRunOf } from '@books/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { decideAiRun, getAiRun } from '../../../shared/api/ai.js';

const SOON_MS = 1500;
const LATER_MS = 4000;
const SOON_LOOKS = 12;
/** About four minutes. The server gives up before that, so this only stops a page from asking for ever. */
const MOST_LOOKS = 70;

const runKey = (id: string) => ['ai', 'run', id] as const;

/**
 * One question to the AI and its answer. `ask` starts it, then the answer is looked up until it is there. `initial` shows an
 * earlier answer without asking (and paying) again.
 */
export function useAiRun<F extends AiFeature>(feature: F, initial: AiRun | null = null) {
  const queryClient = useQueryClient();
  const [asked, setAsked] = useState<string | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const id = asked ?? initial?.id ?? null;
  const { data = null, dataUpdatedAt } = useQuery({
    queryKey: runKey(id ?? ''),
    queryFn: ({ signal }) => getAiRun(id!, signal),
    enabled: id !== null,
    staleTime: Infinity,
    ...(asked === null && initial ? { initialData: initial } : {}),
    refetchInterval: ({ state }) => (state.data?.state !== 'waiting' || state.dataUpdateCount > MOST_LOOKS ? false : state.dataUpdateCount < SOON_LOOKS ? SOON_MS : LATER_MS),
  });
  const looks = id === null ? 0 : (queryClient.getQueryState(runKey(id))?.dataUpdateCount ?? 0);
  const gaveUp = data?.state === 'waiting' && looks > MOST_LOOKS;
  const run = data?.feature === feature ? (data as AiRunOf<F>) : null;

  const start = useMutation({
    mutationFn: (question: () => Promise<AiRun>) => question(),
    onMutate: () => setFailure(null),
    onSuccess: (next) => {
      queryClient.setQueryData(runKey(next.id), next);
      setAsked(next.id);
    },
    onError: setFailure,
  });

  const problem: AiProblem | null = gaveUp ? 'busy' : run?.state === 'failed' ? (run.problem ?? 'unexpected') : null;
  return {
    run,
    result: (run?.state === 'done' ? run.result : null) as AiRunOf<F>['result'],
    waiting: start.isPending || (id !== null && data === null) || (run?.state === 'waiting' && !gaveUp),
    problem,
    /** The question was refused before it was asked, such as when the limit is used up. */
    failure,
    /** Changes when an answer arrives. */
    answeredAt: dataUpdatedAt,
    ask: (question: () => Promise<AiRun>) => start.mutate(question),
    clear: () => {
      setAsked(null);
      setFailure(null);
    },
    /** Told to the server for "how often was it used". Not worth a message when it fails. */
    decide: (decision: 'accepted' | 'dismissed') => {
      if (run?.state === 'done') void decideAiRun(run.id, decision).catch(() => undefined);
    },
  };
}
export type AiRunState = Pick<ReturnType<typeof useAiRun>, 'waiting' | 'problem' | 'failure'>;
