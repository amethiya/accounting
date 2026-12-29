import type { AiBookEntry, AiBooksCheck, AiLanguage, AiRun } from '@books/shared';
import { useQuery } from '@tanstack/react-query';
import { CircleCheck, Sparkles, TriangleAlert } from 'lucide-react';
import { useId, useState } from 'react';
import { Link } from 'react-router-dom';

import { AiState, useAiRun, useAiStatus, useAiStatusKey } from '../../entities/ai/index.js';
import { expensePath } from '../../entities/expense/index.js';
import { billPath } from '../../entities/purchase-document/index.js';
import { invoicePath } from '../../entities/sales-document/index.js';
import { AiButton } from '../../features/ask-ai/index.js';
import { askBooksCheck, getLatestAiRun } from '../../shared/api/ai.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate, formatMonth, todayIso } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { Alert, Badge, CardSkeleton, EmptyState, Label, SectionCard, Select } from '../../shared/ui/index.js';

const MONTHS = 13;
const PATH_OF: Record<AiBookEntry['kind'], (id: string) => string> = { sale: invoicePath, purchase: billPath, expense: expensePath };

/** This month and the twelve before it, newest first. */
function months(): string[] {
  const [year = 0, month = 1] = todayIso().split('-').map(Number);
  return Array.from({ length: MONTHS }, (_, back) => {
    const n = year * 12 + month - 1 - back;
    return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`;
  });
}

/** `/accounting/books-check` (M57): AI looks over one month and lists what a person should look at. It changes nothing. */
export function BooksCheckPage() {
  const { t } = useAppTranslation('ai');
  const { shown, ready } = useAiStatus();
  const key = useAiStatusKey();
  const latest = useQuery({ queryKey: [...key, 'books-check'], queryFn: ({ signal }) => getLatestAiRun('books_check', signal), enabled: ready, staleTime: 0, refetchOnWindowFocus: false, retry: false });
  if (!shown) return <EmptyState icon={Sparkles} title={t('books.off')} description={t('books.offHint')} />;
  if (ready && latest.isPending) return <CardSkeleton className="h-64" />;
  return <Check key={latest.data?.id ?? 'none'} latest={latest.data ?? null} />;
}

function Check({ latest }: { latest: AiRun | null }) {
  const { t, i18n } = useAppTranslation('ai');
  const id = useId();
  const run = useAiRun('books_check', latest);
  const options = months();
  // The month before this one is the one people close now.
  const [month, setMonth] = useState(options[1]!);
  const language: AiLanguage = i18n.language.startsWith('hi') ? 'hi' : 'en';
  return (
    <div className="flex flex-col gap-4">
      <SectionCard title={t('books.title')} description={t('books.description')}>
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex w-56 flex-col gap-1">
              <Label htmlFor={id}>{t('books.month')}</Label>
              <Select id={id} value={month} options={options.map((m) => ({ value: m, label: formatMonth(m, i18n.language) }))} onValueChange={setMonth} />
            </div>
            <AiButton variant="primary" loading={run.waiting} onAsk={() => run.ask(() => askBooksCheck(month, language))}>
              {t('books.ask')}
            </AiButton>
          </div>
          <AiState state={run} waitingText={t('books.waiting')} />
        </div>
      </SectionCard>
      {run.result && !run.waiting ? <Findings result={run.result} /> : null}
    </div>
  );
}

function Findings({ result }: { result: AiBooksCheck }) {
  const { t, i18n } = useAppTranslation('ai');
  const month = formatMonth(result.from.slice(0, 7), i18n.language);
  return (
    <SectionCard title={t('books.found', { count: result.findings.length, month })} description={t('books.looked', { count: result.looked })}>
      <div className="flex flex-col gap-4">
        {result.cut ? <Alert tone="info" title={t('books.cut', { count: result.looked })} /> : null}
        {result.findings.length === 0 ? (
          <EmptyState variant="inline" icon={CircleCheck} title={t('books.nothing')} description={t('books.nothingHint')} />
        ) : (
          <ul className="divide-y divide-border">
            {result.findings.map((finding) => (
              <li key={finding.text} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                <TriangleAlert aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
                <div className="flex min-w-0 flex-1 flex-col items-start gap-1 text-sm">
                  <Badge variant="neutral">{t(`books.kind.${finding.kind}`)}</Badge>
                  <p className="text-text">{finding.text}</p>
                  {finding.entries.map((entry) => (
                    <p key={entry.id} className="text-text-muted">
                      <Link to={PATH_OF[entry.kind](entry.id)} className="font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                        {entry.number || t(`books.entry.${entry.kind}`)}
                      </Link>{' '}
                      {[formatDate(entry.date), entry.party, formatMoney(entry.total)].filter(Boolean).join(' · ')}
                    </p>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="text-sm text-text-muted">{t('books.careful')}</p>
      </div>
    </SectionCard>
  );
}
