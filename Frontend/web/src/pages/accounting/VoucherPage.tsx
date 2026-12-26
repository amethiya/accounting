import { PROFIT_VIEW_KEYS, type ReviewStatusView, type VoucherDetailView, type VoucherWarning } from '@books/shared';
import { ArrowLeft, Pencil } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';

import { VoucherReviewPanel } from './VoucherReviewPanel.js';
import { onAccountForPartyPath } from '../../entities/banking-on-account/index.js';
import { useCostCentreOptions } from '../../entities/cost-centre/index.js';
import { MANUAL_VOUCHER_DOCUMENT, postedChangeBlocked, useReviewStatus } from '../../entities/review-item/index.js';
import {
  VoucherNumber,
  VoucherStatusBadge,
  VoucherTypeBadge,
  VoucherWarnings,
  isManualType,
  moduleLabel,
  sourceLink,
  useVoucher,
} from '../../entities/voucher/index.js';
import { AuditVoucherAction } from '../../features/audit-lock/index.js';
import { DiscardDraftAction } from '../../features/discard-voucher-draft/index.js';
import { PostDraftAction } from '../../features/post-voucher/index.js';
import { PrintPdfMenu } from '../../features/print-pdf/index.js';
import { RaiseRequestAction, raiseLinkLabel } from '../../features/raise-client-request/index.js';
import { ReverseVoucherAction } from '../../features/reverse-voucher/index.js';
import { VoidVoucherAction } from '../../features/void-voucher/index.js';
import { ApiError } from '../../shared/api/client.js';
import { fetchVoucherPdf } from '../../shared/api/printing.js';
import { useAllPermissions } from '../../shared/hooks/useAllPermissions.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { enumLabel, useAccountingTranslation, useRequestsTranslation, useReviewTranslation } from '../../shared/i18n/index.js';
import { formatDate, formatDateTime } from '../../shared/lib/dates.js';
import { formatMoney, isPositiveMoney, sumMoney } from '../../shared/lib/money.js';
import { withDefined } from '../../shared/lib/optional-props.js';
import { usePageCrumb } from '../../shared/lib/page-crumb.js';
import {
  Alert,
  ApiErrorState,
  Button,
  Can,
  DescriptionList,
  FadeIn,
  PageHeader,
  SectionCard,
  SegmentedControl,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableFooter,
  TableHeader,
  TableRow,
  useMediaQuery,
} from '../../shared/ui/index.js';
import { ReviewActions } from '../../widgets/review-panel/index.js';
import { VoucherHistory } from '../../widgets/voucher-history/index.js';

const LINK_CLASS =
  'font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const BACK_CLASS =
  'inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

interface ArrivalState {
  warnings?: VoucherWarning[];
  outcome?: 'draft' | 'posted' | 'edited' | 'submitted';
  changedId?: string;
  /** Submitted: the reviewer's name. */
  reviewer?: string;
  /** Saved as a draft but the submission failed (the reason, already translated). */
  submitError?: string;
  /** A write-off journal made by Settle balance (T-4214): the party and document it is meant to settle. */
  settle?: { partyId: string; documentNumber: string };
}

type Tab = 'details' | 'history' | 'review';
const TABS: readonly Tab[] = ['details', 'history', 'review'];

/** `/accounting/vouchers/:id` (T-0805): the entry, where it came from, its actions per permission, and its edit history. */
export function VoucherPage() {
  const { id } = useParams();
  const { t } = useReviewTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [search, setSearch] = useSearchParams();
  const query = useVoucher(id ?? null);
  usePageCrumb(query.data ? (query.data.number ?? t('accounting:voucher.noNumber')) : null);
  const arrival = (location.state as ArrivalState | null) ?? {};
  const canOpenBanking = usePermission('banking.view');
  const [submittedTo, setSubmittedTo] = useState<string | null>(null);
  const wide = useMediaQuery('(min-width: 1024px)');
  // From xl the history is a card in the right column; below it, it stays a tab (T-4013 D4).
  const xl = useMediaQuery('(min-width: 1280px)');
  const requestedTab = search.get('tab');
  const voucherForStatus = query.data;
  // The server decides what the author may do (T-1005 D1). A source-owned voucher is not a review document.
  const reviewable = Boolean(voucherForStatus && voucherForStatus.ownerModule === null && isManualType(voucherForStatus.type));
  const statusQuery = useReviewStatus(MANUAL_VOUCHER_DOCUMENT, reviewable ? (id ?? null) : null, reviewable);
  // A 404 means the voucher is not a review document after all: fall back to the plain voucher actions.
  const notReviewable = statusQuery.error instanceof ApiError && statusQuery.error.status === 404;
  const status = statusQuery.data;
  const reviewItem = status?.item ? (status as ReviewStatusView & { item: NonNullable<ReviewStatusView['item']> }) : null;
  const rawTab = (TABS as readonly string[]).includes(requestedTab ?? '') ? (requestedTab as Tab) : 'details';
  // On a wide screen the panel sits beside the voucher, so there is no Review tab to be on.
  const tab: Tab = (rawTab === 'review' && (wide || !reviewItem)) || (rawTab === 'history' && xl) ? 'details' : rawTab;
  const hasColumn = xl || (reviewItem !== null && wide);

  if (query.error) {
    return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('accounting:viewer.what')} />;
  }
  const voucher = query.data;
  if (!voucher || !id) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-10 w-80" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  return (
    <FadeIn className="flex flex-col gap-4">
      <Link to="/accounting/vouchers" state={{ changedId: arrival.changedId }} className={`${BACK_CLASS} max-md:hidden`}>
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        {t('accounting:viewer.back')}
      </Link>

      <PageHeader
        title={`${enumLabel(t, 'voucherType', voucher.type)} · ${voucher.number ?? t('accounting:voucher.noNumber')}`}
        {...withDefined('description', voucher.narration ?? undefined)}
        actions={
          <>
          <PrintPdfMenu permission="accounting.print" doc={voucher} load={(options) => fetchVoucherPdf(voucher.id, options)} />
          <Actions
            voucher={voucher}
            status={status ?? null}
            statusReady={!reviewable || notReviewable || status !== undefined}
            onChanged={() => {
              void query.refetch();
              void statusQuery.refetch();
            }}
            onSubmitted={(reviewer) => setSubmittedTo(reviewer)}
            onNavigate={(to) => void navigate(to)}
          />
          </>
        }
      />

      {arrival.outcome === 'posted' && voucher.number ? (
        <Alert tone="success" title={t('accounting:viewer.postedAs', { number: voucher.number })} />
      ) : null}
      {arrival.outcome === 'posted' && arrival.settle && canOpenBanking ? (
        <Alert
          tone="info"
          title={t('accounting:viewer.matchNow', { number: arrival.settle.documentNumber })}
          description={
            <Link to={onAccountForPartyPath(arrival.settle.partyId)} className={LINK_CLASS}>
              {t('accounting:viewer.matchNowLink')}
            </Link>
          }
        />
      ) : null}
      {arrival.outcome === 'draft' ? <Alert tone="success" title={t('accounting:viewer.draftSaved')} /> : null}
      {arrival.outcome === 'edited' ? <Alert tone="success" title={t('accounting:viewer.edited')} /> : null}
      {submittedTo ? <Alert tone="success" title={t('review:page.submitted', { reviewer: submittedTo })} /> : null}
      {arrival.outcome === 'submitted' ? <Alert tone="success" title={t('review:page.submitted', { reviewer: arrival.reviewer ?? '' })} /> : null}
      {arrival.submitError ? <Alert tone="warning" title={t('review:page.draftNotSubmitted', { reason: arrival.submitError })} /> : null}
      {arrival.warnings && arrival.warnings.length > 0 ? <VoucherWarnings warnings={arrival.warnings} /> : null}
      <Notices voucher={voucher} />
      {reviewable && statusQuery.error && !notReviewable ? (
        <Alert
          tone="warning"
          title={t('review:page.statusError')}
          description={
            <button type="button" onClick={() => void statusQuery.refetch()} className={LINK_CLASS}>
              {t('common:actions.retry')}
            </button>
          }
        />
      ) : null}
      {voucher.status === 'draft' && status && !status.item && status.capabilities.canSubmit && !status.capabilities.directPostAllowed ? (
        <Alert tone="info" title={t('review:page.needsReview')} />
      ) : null}

      {xl ? null : (
      <SegmentedControl
        aria-label={t('accounting:viewer.tab.label')}
        options={[
          { value: 'details', label: t('accounting:viewer.tab.details') },
          ...(reviewItem && !wide ? [{ value: 'review', label: t('review:page.tab') }] : []),
          ...(xl ? [] : [{ value: 'history', label: t('accounting:viewer.tab.history') }]),
        ]}
        value={tab}
        onValueChange={(v) => setSearch(v === 'history' || v === 'review' ? { tab: v } : {}, { replace: true })}
        className="self-start"
      />
      )}

      <div className={hasColumn ? 'grid grid-cols-[minmax(0,1fr)_24rem] items-start gap-4' : 'flex flex-col gap-4'}>
        <div className="min-w-0">
          {tab === 'history' ? <VoucherHistory voucherId={voucher.id} /> : tab === 'review' && reviewItem ? <VoucherReviewPanel status={reviewItem} /> : <Details voucher={voucher} />}
        </div>
        {hasColumn ? (
          <div className="flex min-w-0 flex-col gap-4">
            {reviewItem && wide ? <VoucherReviewPanel status={reviewItem} /> : null}
            {xl ? (
              <SectionCard title={t('accounting:history.title')} description={t('accounting:history.cardDescription')}>
                <VoucherHistory voucherId={voucher.id} stacked />
              </SectionCard>
            ) : null}
          </div>
        ) : null}
      </div>
    </FadeIn>
  );
}

interface ActionsProps {
  voucher: VoucherDetailView;
  /** The server's offer for this document; null while it loads, when the voucher is not a review document, or when it failed. */
  status: ReviewStatusView | null;
  /** The status answer is in (or none is coming): controls that depend on it may be decided. */
  statusReady: boolean;
  onChanged: () => void;
  onSubmitted: (reviewer: string) => void;
  onNavigate: (to: string) => void;
}

function Actions({ voucher, status, statusReady, onChanged, onSubmitted, onNavigate }: ActionsProps) {
  const { t } = useAccountingTranslation();
  const { t: tRequests } = useRequestsTranslation();
  // Source-owned vouchers are changed only in their module (D9). Locked, reversed or voided ones offer nothing to edit.
  const owned = voucher.ownerModule !== null;
  const draft = voucher.status === 'draft';
  const posted = voucher.status === 'posted';
  const reversed = voucher.reversedByVoucherId !== null;
  // Under practice review the accounting firm controls a posted manual entry (T-1002 D4): the controls are not offered at all.
  const practiceControlled = isManualType(voucher.type) && status !== null && postedChangeBlocked(status);

  // T-1812 D4c: ask about this voucher, owned or not. The link carries the voucher number and its total.
  const ask = (
    <RaiseRequestAction
      variant="menu"
      link={{
        type: 'voucher',
        id: voucher.id,
        label: raiseLinkLabel({
          number: voucher.number,
          amount: sumMoney(voucher.lines.map((l) => l.debit)),
          fallback: tRequests('requests:link.voucher'),
        }),
      }}
    />
  );
  const audit = <AuditVoucherAction voucher={voucher} onLocked={onChanged} />;
  if (owned) {
    return (
      <>
        {ask}
        {audit}
      </>
    );
  }
  // A reviewable draft shows nothing until the server has said what it may do: never offered, then taken away (fail-closed).
  const legacy = status === null;
  const gate = statusReady && !practiceControlled;
  return (
    <>
      {ask}
      {draft && voucher.editable && statusReady ? (
        <>
          {legacy || status.capabilities.editMode !== null ? (
            <Can permission="accounting.edit">
              <Button asChild variant="outline">
                <Link to={`/accounting/vouchers/${voucher.id}/edit`}>
                  <Pencil aria-hidden="true" className="h-4 w-4" />
                  {t('accounting:viewer.action.edit')}
                </Link>
              </Button>
            </Can>
          ) : null}
          {legacy || !status.item ? (
            <DiscardDraftAction voucher={voucher} onDiscarded={() => onNavigate('/accounting/vouchers?tab=draft')} onStale={onChanged} />
          ) : null}
          {!legacy ? (
            <ReviewActions
              status={status}
              documentType={MANUAL_VOUCHER_DOCUMENT}
              documentId={voucher.id}
              documentVersion={voucher.version}
              onChanged={onChanged}
              onSubmitted={onSubmitted}
              onDiscarded={() => onNavigate('/accounting/vouchers?tab=draft')}
            />
          ) : null}
          {legacy || status.capabilities.directPostAllowed ? <PostDraftAction voucher={voucher} onPosted={onChanged} onStale={onChanged} /> : null}
        </>
      ) : null}
      {posted && voucher.editable && gate ? (
        <>
          <Can permission="accounting.approve">
            <Can permission="accounting.edit">
              <Button asChild variant="outline">
                <Link to={`/accounting/vouchers/${voucher.id}/edit`}>
                  <Pencil aria-hidden="true" className="h-4 w-4" />
                  {t('accounting:viewer.action.edit')}
                </Link>
              </Button>
            </Can>
          </Can>
          <VoidVoucherAction voucher={voucher} onVoided={onChanged} />
        </>
      ) : null}
      {audit}
      {posted && !reversed && gate ? <ReverseVoucherAction voucher={voucher} onReversed={(r) => onNavigate(`/accounting/vouchers/${r.id}`)} /> : null}
    </>
  );
}

function Notices({ voucher }: { voucher: VoucherDetailView }) {
  const { t } = useAccountingTranslation();
  const owned = voucher.ownerModule !== null;
  const link = sourceLink(voucher.source);
  const locked = voucher.status === 'posted' && !owned && !voucher.audited && !voucher.editable && voucher.reversedByVoucherId === null;
  return (
    <>
      {owned ? (
        <Alert
          tone="info"
          title={t('accounting:viewer.source.title', { module: moduleLabel(t, voucher.ownerModule ?? '') })}
          description={
            <span className="flex flex-col gap-1">
              <span>{t('accounting:viewer.source.body')}</span>
              {link ? (
                <Link to={link} className={LINK_CLASS}>
                  {t('accounting:viewer.source.open')}
                </Link>
              ) : null}
            </span>
          }
        />
      ) : null}
      {voucher.status === 'voided' ? (
        <Alert
          tone="warning"
          title={t('accounting:viewer.voided.title')}
          description={t('accounting:viewer.voided.body', {
            who: voucher.voidedBy?.fullName ?? '',
            when: voucher.voidedAt ? formatDateTime(voucher.voidedAt) : '',
            reason: voucher.voidReason ?? '',
          })}
        />
      ) : null}
      {voucher.reversedByVoucherId ? (
        <Alert
          tone="info"
          title={t('accounting:viewer.reversedNotice')}
          description={
            <Link to={`/accounting/vouchers/${voucher.reversedByVoucherId}`} className={LINK_CLASS}>
              {t('accounting:viewer.reversedBy')}
            </Link>
          }
        />
      ) : null}
      {voucher.reversesVoucherId ? (
        <Alert
          tone="info"
          title={t('accounting:viewer.reversesNotice')}
          description={
            <Link to={`/accounting/vouchers/${voucher.reversesVoucherId}`} className={LINK_CLASS}>
              {t('accounting:viewer.reverses')}
            </Link>
          }
        />
      ) : null}
      {voucher.audited ? <Alert tone="info" title={t('accounting:auditLock.notice.title')} description={t('accounting:auditLock.notice.body')} /> : null}
      {locked ? <Alert tone="info" title={t('accounting:viewer.locked.title')} description={t('accounting:viewer.locked.body')} /> : null}
    </>
  );
}

function Details({ voucher }: { voucher: VoucherDetailView }) {
  const { t } = useAccountingTranslation();
  const costCentres = useCostCentreOptions();
  const dash = '—';
  // A ledger's statement shows profit figures, so the link needs `reports.view` and the profit-figure keys; without it the name is plain text.
  const canReports = useAllPermissions(PROFIT_VIEW_KEYS);
  const debit = sumMoney(voucher.lines.map((l) => l.debit));
  const credit = sumMoney(voucher.lines.map((l) => l.credit));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-5 rounded-lg border border-border bg-surface p-5 shadow-card">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <VoucherTypeBadge type={voucher.type} />
              <VoucherStatusBadge status={voucher.status} />
            </div>
            <p className="text-lg font-semibold text-text">
              <VoucherNumber number={voucher.number} />
            </p>
            <p className="text-sm tabular-nums text-text-muted">{formatDate(voucher.date)}</p>
          </div>
          <div className="flex flex-col items-start gap-1 sm:items-end">
            <span className="text-xs font-medium text-text-muted">{t('accounting:viewer.field.amount')}</span>
            <span className="text-2xl font-semibold tabular-nums text-text" data-testid="viewer-amount">
              {formatMoney(voucher.amount)}
            </span>
          </div>
        </div>
        <DescriptionList
          items={[
            { label: t('accounting:viewer.field.reference'), value: voucher.reference ?? dash },
            {
              label: t('accounting:viewer.field.referenceDate'),
              value: voucher.referenceDate ? <span className="tabular-nums">{formatDate(voucher.referenceDate)}</span> : dash,
            },
            { label: t('accounting:viewer.field.narration'), value: voucher.narration ?? dash },
            { label: t('accounting:viewer.field.createdBy'), value: voucher.createdBy.fullName },
            {
              label: t('accounting:viewer.field.postedAt'),
              value: voucher.postedAt ? <span className="tabular-nums">{formatDateTime(voucher.postedAt)}</span> : dash,
            },
            { label: t('accounting:viewer.field.approvedBy'), value: voucher.approvedBy?.fullName ?? dash },
          ]}
        />
      </div>

      <SectionCard title={t('accounting:viewer.lines.title')} bodyClassName="p-0">
        <Table bare maxHeight="none" className="min-w-[34rem]">
          <caption className="sr-only">{t('accounting:viewer.lines.caption')}</caption>
          <TableHeader>
            <tr>
              <TableColumn sticky="first">
                {t('accounting:entry.grid.ledger')}
              </TableColumn>
              <TableColumn align="right" className="w-36">
                {enumLabel(t, 'drCr', 'dr')}
              </TableColumn>
              <TableColumn align="right" className="w-36">
                {enumLabel(t, 'drCr', 'cr')}
              </TableColumn>
              <TableColumn>
                {t('accounting:entry.grid.narration')}
              </TableColumn>
            </tr>
          </TableHeader>
          <TableBody>
            {voucher.lines.map((line) => (
              <TableRow key={line.lineNo}>
                <TableCell sticky="first" rowHeader>
                  {canReports ? (
                    <Link to={`/accounting/ledgers/${line.ledger.id}`} className={LINK_CLASS}>
                      {line.ledger.name}
                    </Link>
                  ) : (
                    <span className="font-medium">{line.ledger.name}</span>
                  )}
                  <span className="block text-xs text-text-subtle">{line.ledger.groupName}</span>
                </TableCell>
                <TableCell kind="money">{isPositiveMoney(line.debit) ? formatMoney(line.debit) : ''}</TableCell>
                <TableCell kind="money">{isPositiveMoney(line.credit) ? formatMoney(line.credit) : ''}</TableCell>
                <TableCell className="text-text-muted">
                  {line.narration ?? ''}
                  {line.costCentreId ? (
                    <span className="block text-xs text-text-subtle">
                      {t('accounting:viewer.lines.costCentre', {
                        name: costCentres.find((c) => c.id === line.costCentreId)?.name ?? t('accounting:entry.grid.inactiveCostCentre'),
                      })}
                    </span>
                  ) : null}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <tr>
              <TableCell sticky="first" rowHeader>
                {t('accounting:viewer.lines.total')}
              </TableCell>
              <TableCell kind="money" data-testid="viewer-total-debit">
                {formatMoney(debit)}
              </TableCell>
              <TableCell kind="money" data-testid="viewer-total-credit">
                {formatMoney(credit)}
              </TableCell>
              <TableCell />
            </tr>
          </TableFooter>
        </Table>
      </SectionCard>
    </div>
  );
}
