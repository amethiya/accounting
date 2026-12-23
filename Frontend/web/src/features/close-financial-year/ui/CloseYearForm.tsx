import { YEAR_END_NOTE_MAX } from '@books/shared';
import type { CloseYearBody, YearEndOverview } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { useInvalidateYearEnd } from '../../../entities/financial-year/index.js';
import { closeFinancialYear } from '../../../shared/api/accounting.js';
import { ApiError } from '../../../shared/api/client.js';
import { translateApiError, useYearEndTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { Alert, Button, FormField, Input, SectionCard, Textarea, toast } from '../../../shared/ui/index.js';

export interface CloseYearFormProps {
  overview: YearEndOverview;
  acknowledgeWarnings: string[];
  /** The partner shares, or `undefined` when the server decides the target (reserves, or nothing to transfer). */
  appropriation: CloseYearBody['appropriation'];
  onClosed: () => void;
  /** The checklist changed since it was read: go back and look at it again. */
  onChecklistStale: (message: string) => void;
}

const CHECKLIST_REASONS: ReadonlySet<string> = new Set(['YEAR_END_BLOCKED', 'YEAR_END_WARNINGS_NOT_ACKNOWLEDGED']);

/** What closing does, an optional note, and the typed confirmation before the one irreversible-looking button (T-2011 D3 step 3). */
export function CloseYearForm({ overview, acknowledgeWarnings, appropriation, onClosed, onChecklistStale }: CloseYearFormProps) {
  const { t } = useYearEndTranslation();
  const invalidate = useInvalidateYearEnd();
  const [note, setNote] = useState('');
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<{ text: string; lockChanged: boolean } | null>(null);
  const { financialYear, lock } = overview;
  const mutation = useMutation({
    mutationFn: () =>
      closeFinancialYear(financialYear.id, {
        acknowledgeWarnings,
        expectedLockedThrough: lock.current,
        ...(appropriation ? { appropriation } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      }),
    // Awaited, so the button stays busy until the page has read the closed year and moved on.
    onSuccess: async () => {
      toast({ tone: 'success', title: t('yearEnd:close.success', { label: financialYear.label }) });
      onClosed();
      await invalidate();
    },
  });

  async function submit() {
    setError(null);
    try {
      await mutation.mutateAsync();
    } catch (e) {
      const text = e instanceof ApiError && e.reason && CHECKLIST_REASONS.has(e.reason) ? t('yearEnd:close.checklistChanged') : translateApiError(e);
      if (e instanceof ApiError && e.reason && CHECKLIST_REASONS.has(e.reason)) onChecklistStale(text);
      else setError({ text, lockChanged: e instanceof ApiError && e.reason === 'ACCOUNTING_LOCK_CHANGED' });
      // After a lock change the user reloads deliberately, so the message stays until then.
      if (!(e instanceof ApiError && e.reason === 'ACCOUNTING_LOCK_CHANGED')) void invalidate();
    }
  }

  const confirmed = typed.trim() === financialYear.label;
  return (
    <SectionCard title={t('yearEnd:close.title', { label: financialYear.label })}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (confirmed && !mutation.isPending) void submit();
        }}
      >
        <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-text" aria-label={t('yearEnd:close.effects')}>
          <li>{t('yearEnd:close.effectLock', { date: formatDate(lock.afterClose) })}</li>
          <li>{t('yearEnd:close.effectClosed', { label: financialYear.label })}</li>
          <li>{t('yearEnd:close.effectCarry')}</li>
          <li>{t('yearEnd:close.effectReopen')}</li>
        </ul>
        <FormField label={t('yearEnd:close.note')} hint={t('yearEnd:close.noteHint')}>
          <Textarea rows={2} maxLength={YEAR_END_NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} />
        </FormField>
        <FormField label={t('yearEnd:close.confirm', { label: financialYear.label })} required className="max-w-xs">
          <Input value={typed} autoComplete="off" onChange={(e) => setTyped(e.target.value)} />
        </FormField>
        {error ? (
          <Alert
            tone="danger"
            title={error.text}
            description={
              error.lockChanged ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setError(null);
                    void invalidate();
                  }}
                >
                  {t('yearEnd:close.reload')}
                </Button>
              ) : undefined
            }
          />
        ) : null}
        <Button type="submit" className="self-start" loading={mutation.isPending} disabled={!confirmed}>
          {t('yearEnd:close.action')}
        </Button>
      </form>
    </SectionCard>
  );
}
