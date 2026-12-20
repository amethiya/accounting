import type { StatementTxnResponse } from '@books/shared';
import { useEffect } from 'react';
import { Trans } from 'react-i18next';
import { Link } from 'react-router-dom';

import { TxnFlags, TxnStatusChip, TxnVoucherChip, isTxnPosted, useStatementTxn } from '../../entities/statement-txn/index.js';
import { useStatementUpload } from '../../entities/statement-upload/index.js';
import { ClearDuplicateButton } from '../../features/clear-txn-duplicate/index.js';
import { TxnSideControl } from '../../features/override-txn-side/index.js';
import { UnassignTxnsAction } from '../../features/unassign-statement-txns/index.js';
import { ApiError } from '../../shared/api/client.js';
import { enumLabel, useStatementTranslation } from '../../shared/i18n/index.js';
import type { StatementT } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { formatConfidence } from '../../shared/lib/statement-format.js';
import {
  Alert,
  Button,
  DescriptionList,
  Drawer,
  Skeleton,
  toast,
} from '../../shared/ui/index.js';
import type { DescriptionItem } from '../../shared/ui/index.js';

const LINK_CLASS = 'text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

function DuplicateNote({ txn }: { txn: StatementTxnResponse }) {
  const { t } = useStatementTranslation();
  const upload = useStatementUpload(txn.duplicateOf?.uploadId ?? null);
  if (!txn.duplicateOf) return null;
  return (
    <Alert
      tone="info"
      title={t('statement:txns.detail.duplicate.title', {
        file: upload.data?.originalFilename ?? t('statement:txns.detail.duplicate.fallbackFile'),
      })}
      description={t('statement:txns.detail.duplicate.body')}
    />
  );
}

function items(t: StatementT, txn: StatementTxnResponse): DescriptionItem[] {
  return [
    { label: t('statement:txns.detail.field.date'), value: <span className="tabular-nums">{formatDate(txn.txnDate)}</span> },
    { label: t('statement:txns.detail.field.channel'), value: enumLabel(t, 'statementChannel', txn.channel) },
    { label: t('statement:txns.detail.field.debit'), value: txn.debit ? formatMoney(txn.debit) : '—' },
    { label: t('statement:txns.detail.field.credit'), value: txn.credit ? formatMoney(txn.credit) : '—' },
    { label: t('statement:txns.detail.field.runningBalance'), value: txn.runningBalance ? formatMoney(txn.runningBalance) : '—' },
    { label: t('statement:txns.detail.field.confidence'), value: formatConfidence(txn.confidence) },
    { label: t('statement:txns.detail.field.detectedAs'), value: txn.detectedPartyRaw ?? '—' },
    {
      label: t('statement:txns.detail.field.detectedParty'),
      value: txn.detectedParty ? (
        <Link to={`/statement/parties/${txn.detectedParty.id}`} className={LINK_CLASS}>
          {txn.detectedParty.name}
        </Link>
      ) : (
        <span className="text-text-muted">{t('statement:txns.row.unidentified')}</span>
      ),
    },
    { label: t('statement:txns.detail.field.bankAccount'), value: txn.bankAccountName },
    { label: t('statement:txns.detail.field.page'), value: txn.page },
    {
      label: t('statement:txns.detail.field.upload'),
      value: (
        <Link to={`/statement/uploads?panel=${txn.uploadId}`} className={LINK_CLASS}>
          {t('statement:txns.detail.viewUpload')}
        </Link>
      ),
    },
    ...(txn.postedAt
      ? [{ label: t('statement:posting.detail.voucher'), value: <TxnVoucherChip txn={txn} /> }]
      : []),
    {
      label: t('statement:txns.detail.field.assigned'),
      value: txn.assignedParty ? (
        <span>
          <Trans
            t={t}
            i18nKey="statement:txns.detail.assignedTo"
            values={{
              party: txn.assignedParty.name,
              by: txn.assignedBy ? t('statement:txns.detail.assignedBy', { name: txn.assignedBy.name }) : '',
              on: txn.assignedAt ? t('statement:txns.detail.assignedOn', { date: formatDate(txn.assignedAt) }) : '',
            }}
            components={{ link: <Link to={`/statement/parties/${txn.assignedParty.id}`} className={LINK_CLASS} /> }}
          />
        </span>
      ) : (
        t('statement:txns.row.notAssigned')
      ),
    },
  ];
}

export interface StatementTxnDetailPanelProps {
  /** The `?panel=<txnId>` value, or `null` when closed. */
  txnId: string | null;
  onClose: () => void;
}

/** The transaction detail `Drawer` (T-4011 D3) (T-0411 WP-C): every extracted field, the side override, "Not a duplicate" and "Remove from party". */
export function StatementTxnDetailPanel({ txnId, onClose }: StatementTxnDetailPanelProps) {
  const { t } = useStatementTranslation();
  const query = useStatementTxn(txnId);
  const txn = query.data;

  useEffect(() => {
    if (query.isError && query.error instanceof ApiError && query.error.status === 404) {
      toast({ tone: 'danger', title: t('statement:txns.detail.notFound') });
      onClose();
    }
  }, [query.isError, query.error, onClose, t]);

  const footer = (
    <div className="flex flex-wrap items-center justify-end gap-2 px-4 py-3 sm:px-6">
      <Button type="button" variant="secondary" onClick={onClose}>
        {t('common:actions.close')}
      </Button>
      {txn ? <ClearDuplicateButton txn={txn} onCleared={onClose} /> : null}
      {txn?.assignedParty ? (
        <UnassignTxnsAction
          fromPartyId={txn.assignedParty.id}
          selection={{ mode: 'ids', ids: [txn.id] }}
          count={1}
          onDone={onClose}
          disabledReason={isTxnPosted(txn) ? t('statement:posting.locked.removeFromParty') : undefined}
        />
      ) : null}
    </div>
  );

  return (
    <Drawer
      open={txnId !== null}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      size="md"
      title={t('statement:txns.detail.title')}
      footer={footer}
    >
      {query.isLoading ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      ) : txn ? (
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <TxnStatusChip txn={txn} />
              <p className="text-xl font-semibold tabular-nums">
                {txn.debit ? (
                  <span className="text-danger">{formatMoney(txn.debit)}</span>
                ) : (
                  <span className="text-success">{formatMoney(txn.credit ?? '0.00')}</span>
                )}
              </p>
            </div>
            <p className="break-words text-base font-medium text-text">{txn.narration}</p>
            {txn.reference ? <p className="break-all text-sm text-text-muted">{t('statement:txns.detail.reference', { reference: txn.reference })}</p> : null}
          </div>
          <TxnFlags txn={txn} />
          <DuplicateNote txn={txn} />
          <DescriptionList items={items(t, txn)} />
          <TxnSideControl txn={txn} />
        </div>
      ) : query.isError ? (
        <Alert tone="danger" title={t('statement:txns.detail.loadError')} />
      ) : null}
    </Drawer>
  );
}
