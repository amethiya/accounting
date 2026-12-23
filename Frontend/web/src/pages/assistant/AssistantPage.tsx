import { ASSISTANT_QUESTION_MAX } from '@books/shared';
import type { AssistantAnswer } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { MessageCircleQuestion } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { askAssistant } from '../../shared/api/assistant.js';
import { translateApiError, useAssistantTranslation } from '../../shared/i18n/index.js';
import { Alert, Button, Card, FormField, Input, PageHeader } from '../../shared/ui/index.js';

const EXAMPLES = ['creditNote', 'owes', 'statement'] as const;
const LINK_CLASS = 'font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

interface Turn {
  id: number;
  question: string;
  result: AssistantAnswer;
}

/** `/ask` (M24): "how do I…" answered from the app's own guides. The conversation lives on this screen only and is never stored. */
export function AssistantPage() {
  const { t, i18n } = useAssistantTranslation();
  const [question, setQuestion] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const ask = useMutation({
    mutationFn: (text: string) => askAssistant({ question: text, language: i18n.language.startsWith('hi') ? 'hi' : 'en' }),
    onSuccess: (result, text) => {
      setTurns((old) => [{ id: old.length + 1, question: text, result }, ...old]);
      setQuestion('');
    },
  });
  const send = (text: string) => {
    if (text.trim().length > 1 && !ask.isPending) ask.mutate(text.trim());
  };

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <PageHeader icon={MessageCircleQuestion} title={t('assistant:title')} description={t('assistant:description')} />
      <form
        className="flex flex-col gap-3 sm:flex-row sm:items-end"
        onSubmit={(event) => {
          event.preventDefault();
          send(question);
        }}
      >
        <FormField label={t('assistant:question')} className="flex-1">
          <Input value={question} maxLength={ASSISTANT_QUESTION_MAX} autoComplete="off" placeholder={t('assistant:placeholder')} onChange={(e) => setQuestion(e.target.value)} />
        </FormField>
        <Button type="submit" loading={ask.isPending} disabled={question.trim().length < 2}>
          {t('assistant:ask')}
        </Button>
      </form>
      {ask.isError ? <Alert tone="danger" title={translateApiError(ask.error)} /> : null}
      {turns.length === 0 ? (
        <div className="flex flex-wrap gap-2">
          {EXAMPLES.map((key) => (
            <Button key={key} type="button" size="sm" variant="secondary" onClick={() => send(t(`assistant:example.${key}`))}>
              {t(`assistant:example.${key}`)}
            </Button>
          ))}
        </div>
      ) : null}
      <ol aria-label={t('assistant:answers')} aria-live="polite" className="flex flex-col gap-4">
        {turns.map((turn) => (
          <li key={turn.id}>
            <Card className="flex flex-col gap-3 p-4 text-sm">
              <p className="text-text-muted">{turn.question}</p>
              <Answer result={turn.result} />
            </Card>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Answer({ result: { answer, others } }: { result: AssistantAnswer }) {
  const { t } = useAssistantTranslation();
  const linked = others.filter((o) => o.route !== null);
  return (
    <>
      {answer ? (
        <>
          <h2 className="text-base font-semibold text-text">{answer.title}</h2>
          <p className="text-text">{answer.reply}</p>
          <ol className="list-decimal space-y-1 ps-5 text-text">
            {answer.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          {answer.tips.map((tip) => (
            <p key={tip} className="text-text-muted">
              {tip}
            </p>
          ))}
          {answer.route ? (
            <Button asChild size="sm" className="self-start">
              <Link to={answer.route}>{t('assistant:open', { title: answer.title })}</Link>
            </Button>
          ) : null}
        </>
      ) : (
        <p className="text-text">
          {t('assistant:unsure')}{' '}
          <Link to="/features" className={LINK_CLASS}>
            {t('assistant:allFeatures')}
          </Link>
        </p>
      )}
      {linked.length > 0 ? (
        <p className="flex flex-wrap gap-x-3 gap-y-1 text-text-muted">
          <span>{t('assistant:others')}</span>
          {linked.map((o) => (
            <Link key={o.featureId} to={o.route ?? '/features'} className={LINK_CLASS}>
              {o.title}
            </Link>
          ))}
        </p>
      ) : null}
    </>
  );
}
