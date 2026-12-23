import { PRACTICE_STATEMENT_FILES_MAX, STATEMENT_PASSWORD_MAX_LENGTH } from '@books/shared';
import type { PracticeStatementClient } from '@books/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Upload, X } from 'lucide-react';
import { useMemo } from 'react';

import { StatementFilesDrop } from './StatementFilesDrop.js';
import { practiceClientKeys } from '../../../entities/practice-client/index.js';
import { MAX_UPLOAD_MB, isPdfFile } from '../../../entities/statement-upload/index.js';
import { translateApiError, useAppTranslation } from '../../../shared/i18n/index.js';
import { Alert, Button, Combobox, Input, SectionCard, Spinner, StatusChip } from '../../../shared/ui/index.js';
import { isReady, useStatementQueue } from '../model/useStatementQueue.js';
import type { QueuedStatement } from '../model/useStatementQueue.js';

export interface ClientStatementsUploadProps {
  firmId: string;
  /** The clients whose statements the caller may upload, with their bank accounts. */
  clients: PracticeStatementClient[];
}

/** Bank statements of many clients in one go (T-2622): pick the files, check whose each one is, send them all. */
export function ClientStatementsUpload({ firmId, clients }: ClientStatementsUploadProps) {
  const { t } = useAppTranslation('clientOverview');
  const queryClient = useQueryClient();
  const queue = useStatementQueue(clients, () => void queryClient.invalidateQueries({ queryKey: practiceClientKeys.uploads(firmId) }));
  const { rows, sending } = queue;
  const ready = rows.filter(isReady).length;
  const sent = rows.filter((row) => row.state === 'sent').length;
  const failed = rows.filter((row) => row.state === 'failed').length;
  const incomplete = rows.filter((row) => row.problem === null && row.state !== 'sent' && row.bankAccountId === null).length;

  return (
    <SectionCard title={t('upload.title')} description={t('upload.description')} bodyClassName="flex flex-col gap-4">
      <StatementFilesDrop max={PRACTICE_STATEMENT_FILES_MAX} disabled={sending} onFiles={queue.add} />
      {queue.leftOut > 0 ? <Alert tone="warning" title={t('upload.leftOut', { count: queue.leftOut, max: PRACTICE_STATEMENT_FILES_MAX })} /> : null}
      {rows.length > 0 ? (
        <>
          <ul aria-label={t('upload.files')} className="flex flex-col divide-y divide-border rounded-md border border-border">
            {rows.map((row) => (
              <FileRow key={row.key} row={row} clients={clients} locked={sending} queue={queue} />
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" disabled={ready === 0 && !sending} loading={sending} onClick={() => void queue.send()}>
              <Upload aria-hidden="true" className="h-4 w-4" />
              {ready > 0 || sending ? t('upload.send', { count: ready }) : t('upload.sendNone')}
            </Button>
            {sent > 0 && !sending ? (
              <Button type="button" variant="outline" onClick={queue.clearSent}>
                {t('upload.clearSent')}
              </Button>
            ) : null}
            <p aria-live="polite" className="text-sm text-text-muted">
              {[
                sent > 0 ? t('upload.sentCount', { count: sent }) : null,
                failed > 0 ? t('upload.failedCount', { count: failed }) : null,
                incomplete > 0 ? t('upload.incomplete', { count: incomplete }) : null,
                queue.paused ? t('upload.paused') : sending ? t('upload.keepOpen') : null,
              ]
                .filter(Boolean)
                .join(' ')}
            </p>
          </div>
        </>
      ) : null}
    </SectionCard>
  );
}

function RowState({ row }: { row: QueuedStatement }) {
  const { t } = useAppTranslation('clientOverview');
  if (row.problem) return <StatusChip tone="danger">{t('upload.state.unusable')}</StatusChip>;
  if (row.state === 'sent') return <StatusChip tone="success">{t('upload.state.sent')}</StatusChip>;
  if (row.state === 'failed') return <StatusChip tone="danger">{t('upload.state.failed')}</StatusChip>;
  if (row.state === 'sending') {
    return (
      <StatusChip tone="info" dot={false}>
        <Spinner size={10} aria-hidden="true" className="border-current border-t-transparent" />
        {t('upload.state.sending')}
      </StatusChip>
    );
  }
  if (row.bankAccountId === null) return <StatusChip tone="warning">{t('upload.state.choose')}</StatusChip>;
  if (row.guessed) return <StatusChip tone="info">{t('upload.state.guessed')}</StatusChip>;
  return <StatusChip tone="neutral">{t('upload.state.ready')}</StatusChip>;
}

function FileRow({ row, clients, locked, queue }: { row: QueuedStatement; clients: PracticeStatementClient[]; locked: boolean; queue: ReturnType<typeof useStatementQueue> }) {
  const { t } = useAppTranslation('clientOverview');
  const client = clients.find((c) => c.id === row.clientId);
  const editable = !locked && row.problem === null && row.state !== 'sent';
  const clientOptions = useMemo(
    () => clients.map((c) => ({ value: c.id, label: c.name, disabled: c.accounts.length === 0, ...(c.accounts.length === 0 ? { hint: t('upload.noAccounts') } : {}) })),
    [clients, t],
  );
  const accountOptions = (client?.accounts ?? []).map((a) => ({ value: a.id, label: t('upload.account', { name: a.name, last4: a.last4 }) }));
  const name = row.file.name;
  return (
    <li className="grid gap-3 p-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1.2fr)_minmax(0,1.2fr)_minmax(0,0.9fr)_auto] lg:items-center">
      <div className="flex min-w-0 flex-col items-start gap-1">
        <span className="max-w-full truncate text-sm font-medium text-text" title={name}>
          {name}
        </span>
        <RowState row={row} />
        {row.problem ? <span className="text-xs text-danger">{t(`upload.problem.${row.problem}`, { maxMb: MAX_UPLOAD_MB })}</span> : null}
        {row.state === 'failed' ? <span className="text-xs text-danger">{translateApiError(row.error)}</span> : null}
      </div>
      <Combobox
        aria-label={t('upload.clientFor', { name })}
        placeholder={t('upload.clientPlaceholder')}
        options={clientOptions}
        value={row.clientId}
        disabled={!editable}
        onValueChange={(next) => queue.setClient(row, next)}
      />
      <Combobox
        aria-label={t('upload.accountFor', { name })}
        placeholder={t('upload.accountPlaceholder')}
        options={accountOptions}
        value={row.bankAccountId}
        disabled={!editable || !client}
        onValueChange={(next) => queue.patch(row.key, { bankAccountId: next, guessed: false })}
      />
      {isPdfFile(row.file) ? (
        <Input
          type="password"
          autoComplete="off"
          maxLength={STATEMENT_PASSWORD_MAX_LENGTH}
          aria-label={t('upload.passwordFor', { name })}
          placeholder={t('upload.password')}
          value={row.password}
          disabled={!editable}
          onChange={(event) => queue.patch(row.key, { password: event.target.value })}
        />
      ) : (
        <span aria-hidden="true" className="hidden lg:block" />
      )}
      <Button type="button" variant="ghost" size="icon" aria-label={t('upload.remove', { name })} disabled={locked} onClick={() => queue.remove(row.key)}>
        <X aria-hidden="true" className="h-4 w-4" />
      </Button>
    </li>
  );
}
