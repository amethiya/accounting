import type { AiClientAnswer } from '@books/shared';
import { useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useId, useState } from 'react';
import type { FormEvent } from 'react';

import { AiState, useAiRun, useAiStatus } from '../../entities/ai/index.js';
import { askClientQuestion, getAiClientAnswer } from '../../shared/api/ai.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { formatMonth } from '../../shared/lib/dates.js';
import { Alert, ApiErrorState, Button, CardSkeleton, EmptyState, Input, Label, SectionCard } from '../../shared/ui/index.js';
import { AiButton } from '../ask-ai/index.js';

const SHORTEST = 3;
const LONGEST = 300;
const EXAMPLES = ['bills', 'late', 'quiet'] as const;

/**
 * A question about the firm's customers, answered with a list to open (M57). The AI only turns the words into a filter; the
 * list is made here, from what this person may see, and nothing can be changed from it.
 */
export function AskAboutClients({ onOpen }: { onOpen: (companyId: string) => void }) {
  const { t } = useAppTranslation('ai');
  const id = useId();
  const { shown } = useAiStatus();
  const [text, setText] = useState('');
  const run = useAiRun('client_question');
  const runId = run.run?.state === 'done' ? run.run.id : null;
  const answer = useQuery({ queryKey: ['ai', 'client-answer', runId], queryFn: ({ signal }) => getAiClientAnswer(runId!, signal), enabled: runId !== null });
  if (!shown) return null;

  const ask = (question: string) => {
    if (question.trim().length >= SHORTEST && !run.waiting) run.ask(() => askClientQuestion(question.trim()));
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    ask(text);
  };
  return (
    <SectionCard title={t('clients.title')} description={t('clients.description')}>
      <div className="flex flex-col gap-3">
        <form onSubmit={submit} className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <Label htmlFor={id} className="sr-only">
              {t('clients.label')}
            </Label>
            <Input id={id} value={text} maxLength={LONGEST} placeholder={t('clients.example.bills')} onChange={(e) => setText(e.target.value)} />
          </div>
          <AiButton variant="primary" loading={run.waiting} disabled={text.trim().length < SHORTEST} onAsk={() => ask(text)}>
            {t('clients.ask')}
          </AiButton>
        </form>
        {run.run === null && !run.waiting ? (
          <div className="flex flex-wrap gap-2">
            {EXAMPLES.map((example) => (
              <Button
                key={example}
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setText(t(`clients.example.${example}`));
                  ask(t(`clients.example.${example}`));
                }}
              >
                {t(`clients.example.${example}`)}
              </Button>
            ))}
          </div>
        ) : null}
        <AiState state={run} />
        {runId === null || run.waiting ? null : answer.data ? (
          <Answer answer={answer.data} onOpen={onOpen} onClear={run.clear} />
        ) : answer.isError ? (
          <ApiErrorState error={answer.error} onRetry={() => void answer.refetch()} what={t('clients.what')} />
        ) : (
          <CardSkeleton className="h-24" />
        )}
      </div>
    </SectionCard>
  );
}

function Answer({ answer, onOpen, onClear }: { answer: AiClientAnswer; onOpen: (companyId: string) => void; onClear: () => void }) {
  const { t, i18n } = useAppTranslation('ai');
  const { filter, total, rows } = answer;
  if (!filter.understood) return <Alert tone="info" title={t('clients.notUnderstood')} description={t('clients.canAnswer')} />;
  const papers = filter.papers;
  /** How the question was understood, so that a wrong reading is noticed. */
  const read = [
    ...(papers ? [t(papers.sent ? 'clients.read.sent' : 'clients.read.notSent', { what: t(`clients.papers.${papers.kind ?? 'any'}`), month: formatMonth(papers.period, i18n.language) })] : []),
    ...filter.conditions.map((c) => t(`clients.read.${c.is}`, { field: t(`clients.field.${c.field}`), value: c.field === 'health' ? t(`clients.health.${c.value as 'ok'}`) : c.value })),
    ...(filter.name ? [t('clients.read.name', { name: filter.name })] : []),
  ].join(t(filter.match === 'all' ? 'clients.read.and' : 'clients.read.or'));
  return (
    <section aria-label={t('clients.answer')} className="flex flex-col gap-2" aria-live="polite">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm text-text">
          <span className="font-semibold">{t('clients.found', { count: total })}</span> <span className="text-text-muted">{read}</span>
        </p>
        <Button type="button" size="icon" variant="ghost" aria-label={t('clients.clear')} onClick={onClear}>
          <X aria-hidden="true" className="h-4 w-4" />
        </Button>
      </div>
      {rows.length === 0 ? (
        <EmptyState variant="inline" title={t('clients.nobody')} />
      ) : (
        <ul className="max-h-96 divide-y divide-border overflow-y-auto rounded-lg border border-border">
          {rows.map((row) => (
            <li key={row.company.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-2 text-sm">
              <button
                type="button"
                onClick={() => onOpen(row.company.id)}
                className="min-w-0 rounded-sm text-left font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {row.company.name}
              </button>
              <span className="text-text-muted">
                {row.values.map((v) => (v.field === 'health' ? t(`clients.health.${v.value as 'ok'}`) : t('clients.value', { field: t(`clients.field.${v.field}`), value: v.value || '-' }))).join(' · ')}
              </span>
            </li>
          ))}
        </ul>
      )}
      {total > rows.length ? <p className="text-sm text-text-muted">{t('clients.more', { count: total - rows.length })}</p> : null}
    </section>
  );
}
