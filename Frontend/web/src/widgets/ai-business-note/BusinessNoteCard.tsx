import { AI_LANGUAGES } from '@books/shared';
import type { AiLanguage, AiRun } from '@books/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { AiState, useAiRun, useAiStatus, useAiStatusKey } from '../../entities/ai/index.js';
import { AiButton } from '../../features/ask-ai/index.js';
import { askBusinessNote, getLatestAiRun } from '../../shared/api/ai.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { formatMonth } from '../../shared/lib/dates.js';
import { SectionCard, SegmentedControl } from '../../shared/ui/index.js';

const LANGUAGE_NAME: Record<AiLanguage, string> = { en: 'English', hi: 'हिन्दी' };

/** Last month told in a few plain sentences, in English or Hindi (M57). Every figure in it comes from the books. */
export function BusinessNoteCard() {
  const { shown, ready } = useAiStatus();
  const key = useAiStatusKey();
  const latest = useQuery({ queryKey: [...key, 'business-note'], queryFn: ({ signal }) => getLatestAiRun('business_note', signal), enabled: ready, staleTime: 0, refetchOnWindowFocus: false, retry: false });
  if (!shown || (ready && latest.isPending)) return null;
  return <Card key={latest.data?.id ?? 'none'} latest={latest.data ?? null} />;
}

function Card({ latest }: { latest: AiRun | null }) {
  const { t, i18n } = useAppTranslation('ai');
  const run = useAiRun('business_note', latest);
  const { result } = run;
  const [language, setLanguage] = useState<AiLanguage>(result?.language ?? (i18n.language.startsWith('hi') ? 'hi' : 'en'));
  return (
    <SectionCard
      title={t('note.title')}
      description={result ? t('note.about', { month: formatMonth(result.from.slice(0, 7), i18n.language) }) : t('note.description')}
      actions={
        <SegmentedControl aria-label={t('note.language')} value={language} onValueChange={(v) => setLanguage(v as AiLanguage)} options={AI_LANGUAGES.map((l) => ({ value: l, label: LANGUAGE_NAME[l] }))} />
      }
    >
      <div className="flex flex-col items-start gap-3">
        {result && !run.waiting ? (
          <div lang={result.language} className="space-y-2 text-base text-text">
            {result.lines.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
        ) : null}
        <AiState state={run} />
        {run.waiting ? null : (
          <AiButton size="sm" onAsk={() => run.ask(() => askBusinessNote(language))}>
            {t(result ? 'note.again' : 'note.ask')}
          </AiButton>
        )}
      </div>
    </SectionCard>
  );
}
