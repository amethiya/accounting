import type { BookImportView } from '@books/shared';
import { useState } from 'react';

import { problemCount, useConfirmBookImport } from '../../../entities/book-import/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { translateApiError, useBookImportTranslation } from '../../../shared/i18n/index.js';
import { Alert, Button, Checkbox, SectionCard } from '../../../shared/ui/index.js';

/** The last step (`accounting.approve`). Rows with problems stop it until the person chooses to leave them out. */
export function ConfirmBookImport({ view }: { view: BookImportView }) {
  const { t } = useBookImportTranslation();
  const canApprove = usePermission('accounting.approve');
  const confirm = useConfirmBookImport(view.id);
  const [leaveOut, setLeaveOut] = useState(false);
  const { analysis } = view;
  if (!analysis) return null;
  const problems = problemCount(analysis);
  const blocked = analysis.blockers.length > 0;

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
      {analysis.counts.entry.total > 0 ? <p className="text-sm text-text-muted">{t('bookImport:confirm.gst')}</p> : null}
      {problems > 0 && !blocked ? (
        <Checkbox label={t('bookImport:confirm.leaveOut', { count: problems })} hint={t('bookImport:confirm.leaveOutHint')} checked={leaveOut} onChange={(e) => setLeaveOut(e.target.checked)} />
      ) : null}
      {confirm.isError ? <Alert tone="danger" title={translateApiError(confirm.error)} /> : null}
      {canApprove ? (
        <Button
          type="button"
          className="self-start"
          loading={confirm.isPending}
          disabled={blocked || (problems > 0 && !leaveOut)}
          onClick={() => confirm.mutate({ expectedVersion: view.version, leaveOutProblems: problems > 0 && leaveOut })}
        >
          {t('bookImport:confirm.action')}
        </Button>
      ) : (
        <p className="text-sm text-text-muted">{t('bookImport:confirm.noPermission')}</p>
      )}
    </SectionCard>
  );
}
