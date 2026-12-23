import type { BookImportView } from '@books/shared';
import { useState } from 'react';

import { problemCount, useConfirmBookImport } from '../../../entities/book-import/index.js';
import { ApiError } from '../../../shared/api/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { translateApiError, useBookImportTranslation } from '../../../shared/i18n/index.js';
import { Alert, Button, Checkbox, RadioCards, SectionCard } from '../../../shared/ui/index.js';

/** The last step (`accounting.approve`). Rows with problems stop it until the person chooses to leave them out. */
export function ConfirmBookImport({ view }: { view: BookImportView }) {
  const { t } = useBookImportTranslation();
  const canApprove = usePermission('accounting.approve');
  const confirm = useConfirmBookImport(view.id);
  const [leaveOut, setLeaveOut] = useState(false);
  const [asDrafts, setAsDrafts] = useState(view.mapping.asDrafts);
  const { analysis, purpose } = view;
  if (!analysis) return null;
  const problems = problemCount(analysis);
  const blocked = analysis.blockers.length > 0;
  // Shop sales have no draft stage, so "submit it for review instead" would be a dead end here.
  const reviewed = purpose === 'shops' && confirm.error instanceof ApiError && confirm.error.code === 'REVIEW_SUBMISSION_REQUIRED';

  return (
    <SectionCard title={t('bookImport:confirm.title')} description={t('bookImport:confirm.body')} bodyClassName="flex flex-col gap-4">
      {blocked ? (
        <Alert
          tone="warning"
          title={t('bookImport:confirm.fixFirst')}
          description={
            <span className="flex flex-col gap-1">
              {analysis.blockers.map((b) => (
                <span key={b}>{t(`bookImport:blocker.${b}`)}</span>
              ))}
            </span>
          }
        />
      ) : null}
      {purpose === 'documents' && !blocked ? (
        <RadioCards
          aria-label={t('bookImport:confirm.how')}
          columns={2}
          value={asDrafts ? 'drafts' : 'post'}
          onValueChange={(next) => setAsDrafts(next === 'drafts')}
          options={[
            { value: 'post', label: t('bookImport:confirm.post'), description: t('bookImport:confirm.postHint') },
            { value: 'drafts', label: t('bookImport:confirm.drafts'), description: t('bookImport:confirm.draftsHint') },
          ]}
        />
      ) : null}
      {(purpose !== 'books' || analysis.counts.entry.total > 0) && !asDrafts ? <p className="text-sm text-text-muted">{t(`bookImport:purpose.${purpose}.confirmNote`)}</p> : null}
      {problems > 0 && !blocked ? (
        <Checkbox label={t('bookImport:confirm.leaveOut', { count: problems })} hint={t(`bookImport:purpose.${purpose}.leaveOutHint`)} checked={leaveOut} onChange={(e) => setLeaveOut(e.target.checked)} />
      ) : null}
      {confirm.isError ? <Alert tone="danger" title={reviewed ? t('bookImport:confirm.shopReviewed') : translateApiError(confirm.error)} /> : null}
      {canApprove ? (
        <Button
          type="button"
          className="self-start"
          loading={confirm.isPending}
          disabled={blocked || (problems > 0 && !leaveOut)}
          onClick={() => confirm.mutate({ expectedVersion: view.version, leaveOutProblems: problems > 0 && leaveOut, asDrafts })}
        >
          {asDrafts ? t('bookImport:confirm.actionDrafts') : t(`bookImport:purpose.${purpose}.action`)}
        </Button>
      ) : (
        <p className="text-sm text-text-muted">{t('bookImport:confirm.noPermission')}</p>
      )}
    </SectionCard>
  );
}
