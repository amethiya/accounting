import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';

import { useAreaName } from '../../entities/customer/index.js';
import { askImproveNote, getLatestImproveNote } from '../../shared/api/index.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { formatRelative } from '../../shared/lib/retention-format.js';
import { Alert, Button, SectionCard, Spinner, toast } from '../../shared/ui/index.js';

const KEY = ['platform', 'ai', 'improve'] as const;
const LOOK_AGAIN_MS = 3000;

/** M57: AI turns the counts of this page into a short list of what to work on. It is asked only when somebody presses the button. */
export function ImproveNote() {
  const { t, i18n } = useAppTranslation('ai');
  const nameOf = useAreaName();
  const queryClient = useQueryClient();
  const latest = useQuery({
    queryKey: KEY,
    queryFn: ({ signal }) => getLatestImproveNote(signal),
    retry: false,
    refetchInterval: (query) => (query.state.data?.state === 'waiting' ? LOOK_AGAIN_MS : false),
  });
  const ask = useMutation({
    mutationFn: askImproveNote,
    onSuccess: (run) => queryClient.setQueryData(KEY, run),
    onError: (error) => toast({ tone: 'danger', title: translateApiError(error) }),
  });
  const run = latest.data?.feature === 'improve_note' ? latest.data : null;
  const waiting = run?.state === 'waiting';
  return (
    <SectionCard
      title={t('improve.title')}
      description={t('improve.description')}
      actions={
        <Button variant="secondary" loading={ask.isPending || waiting} onClick={() => ask.mutate()}>
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          {t(run?.result ? 'improve.again' : 'improve.ask')}
        </Button>
      }
    >
      <div aria-live="polite">
        {waiting ? (
          <p className="flex items-center gap-2 text-sm text-text-muted">
            <Spinner /> {t('improve.waiting')}
          </p>
        ) : null}
        {run?.state === 'failed' ? <Alert tone="warning" title={t(`problem.${run.problem ?? 'unexpected'}`)} /> : null}
        {run?.result ? (
          <>
            <ol className="flex list-decimal flex-col gap-3 pl-5 text-sm">
              {run.result.points.map((point) => (
                <li key={point.what}>
                  <span className="block font-semibold text-text">{point.area ? `${nameOf(point.area)}: ${point.what}` : point.what}</span>
                  <span className="block text-text-muted">{point.why}</span>
                </li>
              ))}
            </ol>
            <p className="mt-3 text-sm text-text-muted">{t('improve.from', { when: formatRelative(run.createdAt, i18n.language), days: run.result.days })}</p>
          </>
        ) : null}
      </div>
    </SectionCard>
  );
}
