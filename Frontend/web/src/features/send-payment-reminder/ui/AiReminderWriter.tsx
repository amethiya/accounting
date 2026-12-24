import { AI_REMINDER_LANGUAGES, AI_REMINDER_TONES, REMINDER_BODY_MAX, REMINDER_SUBJECT_MAX } from '@books/shared';
import type { AiReminderLanguage } from '@books/shared';
import { useEffect, useId, useRef, useState } from 'react';

import { AiState, useAiRun, useAiStatus } from '../../../entities/ai/index.js';
import { askReminderText } from '../../../shared/api/ai.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { useSessionStore } from '../../../shared/model/session.store.js';
import { Label, Select } from '../../../shared/ui/index.js';
import { AiButton } from '../../ask-ai/index.js';

type Tone = (typeof AI_REMINDER_TONES)[number];

/** Each language in its own letters, so that people find theirs. */
const LANGUAGE_NAME: Record<AiReminderLanguage, string> = { en: 'English', hi: 'हिन्दी', gu: 'ગુજરાતી', mr: 'मराठी', ta: 'தமிழ்', te: 'తెలుగు', kn: 'ಕನ್ನಡ', bn: 'বাংলা', pa: 'ਪੰਜਾਬੀ' };

/** AI writes the words with places for the names and the amount (M57); those are filled in here, so they never leave. The person reads it, changes it and presses Send. */
export function AiReminderWriter({ customer, amount, onWritten }: { customer: string; amount: string; onWritten: (text: { subject: string; body: string }) => void }) {
  const { t } = useAppTranslation('ai');
  const id = useId();
  const { shown } = useAiStatus();
  const company = useSessionStore((s) => s.via?.name ?? '');
  const [tone, setTone] = useState<Tone>('friendly');
  const [language, setLanguage] = useState<AiReminderLanguage>('en');
  const run = useAiRun('reminder_text');
  const used = useRef<string | null>(null);

  const { result } = run;
  const runId = run.run?.id ?? null;
  useEffect(() => {
    if (!result || used.current === runId) return;
    used.current = runId;
    const places: Record<string, string> = { '{customer}': customer, '{company}': company, '{amount}': formatMoney(amount) };
    const fill = (text: string) => text.replace(/\{(customer|company|amount)\}/g, (place) => places[place] ?? place);
    onWritten({ subject: fill(result.subject).slice(0, REMINDER_SUBJECT_MAX), body: fill(result.body).slice(0, REMINDER_BODY_MAX) });
  }, [result, runId, customer, company, amount, onWritten]);

  if (!shown) return null;
  return (
    <section aria-label={t('reminder.title')} className="flex flex-col gap-3 rounded-lg border border-border bg-surface-muted p-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-36 flex-1 flex-col gap-1">
          <Label htmlFor={`${id}-language`}>{t('reminder.language')}</Label>
          <Select id={`${id}-language`} value={language} options={AI_REMINDER_LANGUAGES.map((l) => ({ value: l, label: LANGUAGE_NAME[l] }))} onValueChange={(v) => setLanguage(v as AiReminderLanguage)} />
        </div>
        <div className="flex min-w-36 flex-1 flex-col gap-1">
          <Label htmlFor={`${id}-tone`}>{t('reminder.tone')}</Label>
          <Select id={`${id}-tone`} value={tone} options={AI_REMINDER_TONES.map((v) => ({ value: v, label: t(`reminder.tones.${v}`) }))} onValueChange={(v) => setTone(v as Tone)} />
        </div>
        <AiButton loading={run.waiting} onAsk={() => run.ask(() => askReminderText(tone, language))}>
          {t('reminder.write')}
        </AiButton>
      </div>
      <AiState state={run} />
      {result && !run.waiting ? <p className="text-sm text-text-muted">{t('reminder.read')}</p> : null}
    </section>
  );
}
