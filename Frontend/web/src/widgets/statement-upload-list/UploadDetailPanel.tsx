import type { StatementUploadResponse } from '@books/shared';
import { useEffect } from 'react';
import { Link } from 'react-router-dom';

import { UploadStatusBadge, UploadStepper, isUploadInFlight, uploadFailureText, useStatementUpload, warningText } from '../../entities/statement-upload/index.js';
import { DiscardUploadAction } from '../../features/discard-statement-upload/index.js';
import { MapColumnsStep } from '../../features/map-statement-columns/index.js';
import { RetryUploadForm } from '../../features/retry-statement-upload/index.js';
import { ApiError } from '../../shared/api/client.js';
import { enumLabel, useStatementTranslation } from '../../shared/i18n/index.js';
import type { StatementT } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatCount } from '../../shared/lib/format-count.js';
import { formatMoney } from '../../shared/lib/money.js';
import {
  Alert,
  Button,
  DescriptionList,
  Drawer,
  Skeleton,
  Spinner,
  StatusChip,
  toast,
} from '../../shared/ui/index.js';
import type { DescriptionItem } from '../../shared/ui/index.js';

function BalanceCheck({ upload }: { upload: StatementUploadResponse }) {
  const { t } = useStatementTranslation();
  if (upload.balanceCheck === 'ok') {
    return <StatusChip tone="success">{enumLabel(t, 'statementBalanceCheck', 'ok')}</StatusChip>;
  }
  if (upload.balanceCheck === 'mismatch') {
    const n = upload.balanceMismatchCount;
    return (
      <StatusChip tone="warning" className="whitespace-normal">
        {t('statement:upload.detail.balanceMismatch', { count: n, n: formatCount(n) })}
      </StatusChip>
    );
  }
  return <StatusChip tone="neutral">{enumLabel(t, 'statementBalanceCheck', 'unavailable')}</StatusChip>;
}

function summaryItems(t: StatementT, upload: StatementUploadResponse): DescriptionItem[] {
  const period =
    upload.periodFrom && upload.periodTo ? `${formatDate(upload.periodFrom)} – ${formatDate(upload.periodTo)}` : '—';
  const duplicates = upload.duplicateCount;
  return [
    { label: t('statement:upload.detail.field.period'), value: <span className="tabular-nums">{period}</span> },
    { label: t('statement:upload.detail.field.rows'), value: <span className="tabular-nums">{formatCount(upload.rowCount)}</span> },
    { label: t('statement:upload.detail.field.pages'), value: upload.pageCount ?? '—' },
    { label: t('statement:upload.detail.field.bankDetected'), value: upload.bankDetected ?? '—' },
    { label: t('statement:upload.detail.field.parser'), value: upload.parserUsed ?? '—' },
    { label: t('statement:upload.detail.field.openingBalance'), value: upload.openingBalance ? formatMoney(upload.openingBalance) : '—' },
    { label: t('statement:upload.detail.field.closingBalance'), value: upload.closingBalance ? formatMoney(upload.closingBalance) : '—' },
    { label: t('statement:upload.detail.field.balanceCheck'), value: <BalanceCheck upload={upload} /> },
    { label: t('statement:upload.detail.field.lowConfidence'), value: formatCount(upload.lowConfidenceCount) },
    {
      label: t('statement:upload.detail.field.duplicates'),
      value:
        duplicates === 0
          ? t('statement:upload.detail.duplicates.none')
          : t('statement:upload.detail.duplicates.some', { count: duplicates, n: formatCount(duplicates) }),
    },
  ];
}

function WarningList({ items }: { items: { key: string; text: string }[] }) {
  return (
    <ul className="flex flex-col gap-2">
      {items.map((item) => (
        <li key={item.key} className="flex items-start gap-2 rounded-md border border-warning bg-warning-subtle p-3 text-sm">
          <span className="min-w-0 break-words text-text">{item.text}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Every engine and parser warning. Never collapsed: shown whenever there is at least one.
 * A warning with a code is translated from its params; one without (a parser warning, which
 * has no code yet) is shown as the data it is, under a translated heading (T-0504 D4).
 */
function Warnings({ upload }: { upload: StatementUploadResponse }) {
  const { t } = useStatementTranslation();
  if (upload.warnings.length === 0) return null;
  const coded: { key: string; text: string }[] = [];
  const reader: { key: string; text: string }[] = [];
  upload.warnings.forEach((warning, index) => {
    const text = warningText(t, warning);
    if (text !== null) coded.push({ key: `${index}`, text });
    else reader.push({ key: `${index}`, text: warning.message });
  });
  return (
    <>
      {coded.length > 0 ? (
        <section aria-labelledby="upload-warnings-heading" className="flex flex-col gap-2">
          <h3 id="upload-warnings-heading" className="text-sm font-semibold text-text">
            {t('statement:upload.warning.heading', { count: coded.length })}
          </h3>
          <WarningList items={coded} />
        </section>
      ) : null}
      {reader.length > 0 ? (
        <section aria-labelledby="upload-reader-notes-heading" className="flex flex-col gap-2">
          <h3 id="upload-reader-notes-heading" className="text-sm font-semibold text-text">
            {t('statement:upload.warning.parserHeading')}
          </h3>
          <WarningList items={reader} />
        </section>
      ) : null}
    </>
  );
}

export interface UploadDetailPanelProps {
  /** The `?panel=<id>` value, or `null` when closed. */
  uploadId: string | null;
  onClose: () => void;
}

/**
 * The upload detail `Sheet` (T-0411 WP-B). Polls the upload every 3 s while it
 * is queued or processing (U4) and shows, by status: a live "Reading your
 * statement…" line, the column-mapping step, the parsed summary with every
 * warning, or the failure with Retry.
 */
export function UploadDetailPanel({ uploadId, onClose }: UploadDetailPanelProps) {
  const { t } = useStatementTranslation();
  const query = useStatementUpload(uploadId);
  const upload = query.data;

  useEffect(() => {
    if (query.isError && query.error instanceof ApiError && query.error.status === 404) {
      toast({ tone: 'danger', title: t('statement:upload.detail.notFound') });
      onClose();
    }
  }, [query.isError, query.error, onClose, t]);

  const inFlight = upload ? isUploadInFlight(upload.status) : false;

  const footer = upload ? (
    <div className="flex flex-wrap items-center justify-end gap-2 px-4 py-3 sm:px-6">
      <Button type="button" variant="secondary" onClick={onClose}>
        {t('common:actions.close')}
      </Button>
      <DiscardUploadAction upload={upload} onDiscarded={onClose} />
      {upload.status === 'parsed' ? (
        <Button asChild>
          <Link to={`/statement/transactions?uploadId=${upload.id}`}>{t('statement:upload.detail.viewTransactions')}</Link>
        </Button>
      ) : null}
    </div>
  ) : undefined;

  return (
    <Drawer
      open={uploadId !== null}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      size="lg"
      title={<span className="break-all">{upload?.originalFilename ?? t('statement:upload.detail.fallbackTitle')}</span>}
      {...(upload ? { description: `${upload.bankAccountName} · ${enumLabel(t, 'fileType', upload.fileType)}` } : {})}
      footer={footer}
    >
      {query.isLoading ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      ) : query.isError && !upload ? (
        <Alert
          tone="danger"
          title={t('statement:upload.detail.loadError.title')}
          description={t('statement:upload.detail.loadError.description')}
        />
      ) : upload ? (
        <div className="flex flex-col gap-5">
          <UploadStepper status={upload.status} />
          <div className="flex flex-wrap items-center gap-3">
            <UploadStatusBadge status={upload.status} />
            <p aria-live="polite" className="flex items-center gap-2 text-sm text-text-muted">
              {inFlight ? (
                <>
                  <Spinner size={14} aria-hidden="true" />
                  {t('statement:upload.detail.reading')}
                </>
              ) : null}
            </p>
          </div>

          {upload.status === 'needs_mapping' ? <MapColumnsStep key={upload.id} upload={upload} /> : null}

          {upload.status === 'failed' ? (
            <div className="flex flex-col gap-4">
              <Alert tone="danger" title={uploadFailureText(t, upload.failureCode)} />
              <RetryUploadForm upload={upload} />
            </div>
          ) : null}

          {upload.status === 'discarded' ? <Alert tone="info" title={t('statement:upload.detail.discarded')} /> : null}

          {upload.status === 'parsed' ? <DescriptionList items={summaryItems(t, upload)} /> : null}

          <Warnings upload={upload} />
        </div>
      ) : null}
    </Drawer>
  );
}
