import type { ProjectCandidateView, ProjectEntryBody } from '@books/shared';
import { useState } from 'react';

import { listProjectCandidates } from '../../shared/api/projects.js';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { translateApiError, useProjectsTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { Alert, Button, FormField, Input, PlainTable, QuantityField, col } from '../../shared/ui/index.js';

/** Finds a posted entry and gives it, or a share of it, to the project. */
export function EntryPicker({ onPick }: { onPick: (body: ProjectEntryBody) => Promise<unknown> }) {
  const { t } = useProjectsTranslation();
  const [text, setText] = useState('');
  const [share, setShare] = useState('100');
  const [error, setError] = useState<string | null>(null);
  const search = useDebouncedValue(text.trim(), 250);
  const query = useModuleQuery(['projects', 'candidates', search], (signal) => listProjectCandidates({ page: 1, pageSize: 20, search: search || undefined }, signal));
  const pick = async (row: ProjectCandidateView) => {
    setError(null);
    try {
      await onPick({ voucherId: row.id, share: Number(share) > Number(row.shareLeft) && share === '100' ? row.shareLeft : share });
    } catch (failure) {
      setError(translateApiError(failure));
    }
  };
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Input type="search" aria-label={t('projects:entries.search')} placeholder={t('projects:entries.search')} value={text} onChange={(e) => setText(e.target.value)} className="self-start sm:mt-6" />
        <FormField label={t('projects:entries.share')} hint={t('projects:entries.shareHint')}>
          <QuantityField value={share} onChange={setShare} />
        </FormField>
      </div>
      {error ? <Alert tone="danger" title={error} /> : null}
      <PlainTable<ProjectCandidateView>
        tableId="projects.candidates"
        rows={query.data?.data ?? []}
        loading={query.isLoading}
        emptyTitle={t('projects:entries.none')}
        columns={[
          col('number', t('projects:entries.number'), (r) => r.number, { mobile: 'title' }),
          col('date', t('projects:field.date'), (r) => formatDate(r.date), { kind: 'date', mobile: 'subtitle' }),
          col('details', t('projects:entries.details'), (r) => r.narration ?? '—'),
          col('income', t('projects:entries.income'), (r) => formatMoney(r.income), { kind: 'money' }),
          col('expense', t('projects:entries.expense'), (r) => formatMoney(r.expense), { kind: 'money' }),
          col('pick', t('common:record.actions'), (r) => (
            <Button type="button" size="sm" variant="secondary" aria-label={`${t('projects:entries.choose')} ${r.number}`} onClick={() => void pick(r)}>
              {t('projects:entries.choose')}
            </Button>
          )),
        ]}
      />
    </div>
  );
}
