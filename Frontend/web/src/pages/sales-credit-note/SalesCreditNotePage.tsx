import type { ReviewStatusView, SalesDocumentDetail, SalesIssue } from '@books/shared';
import { ArrowLeft, Pencil } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';

import { CreditNoteReviewPanel } from './CreditNoteReviewPanel.js';
import { isReviewConflict, postedChangeBlocked, useFetchReviewStatus, useReviewStatus, useReviewerName } from '../../entities/review-item/index.js';
import {
  CREDIT_NOTES_PATH,
  DocumentNumber,
  DocumentSummaryCard,
  EinvoiceLink,
  SalesIssuesBanner,
  SalesStatusChip,
  SalesTotalsPanel,
  creditNotePath,
  invoicePath,
  useCreditNote,
} from '../../entities/sales-document/index.js';
import { DiscardSalesDocumentAction } from '../../features/discard-sales-document/index.js';
import { PostSalesDocumentAction } from '../../features/post-sales-document/index.js';
import { PrintSalesDocument } from '../../features/print-sales-document/index.js';
import { SettlePrefillBanner } from '../../features/settle-balance/index.js';
import type { SettleArrival } from '../../features/settle-balance/index.js';
import { useSubmitForReview } from '../../features/submit-for-review/index.js';
import { VoidSalesDocumentAction } from '../../features/void-sales-document/index.js';
import { ApiError } from '../../shared/api/client.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { enumLabel, stateName, translateApiError, useSalesTranslation } from '../../shared/i18n/index.js';
import { formatDate, formatDateTime } from '../../shared/lib/dates.js';
import { formatMoney, formatPercent, formatQuantity, formatRate, sumMoney } from '../../shared/lib/money.js';
import { usePageCrumb } from '../../shared/lib/page-crumb.js';
import { Alert, ApiErrorState, Button, Can, DescriptionList, FreeGoods, FadeIn, LotList, MoreActions, PageContainer, PageHeader, PageSkeleton, SectionCard, toast } from '../../shared/ui/index.js';
import { CreditNoteEntry } from '../../widgets/credit-note-entry/index.js';
import type { CreditNoteEntryOutcome } from '../../widgets/credit-note-entry/index.js';
import { RecordHistoryButton } from '../../widgets/record-history/index.js';
import { ReviewActions } from '../../widgets/review-panel/index.js';

const LINK_CLASS = 'font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const BACK_CLASS =
  'inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const DOCUMENT_TYPE = 'credit_note';

interface ArrivalState {
  warnings?: SalesIssue[] | undefined;
  outcome?: CreditNoteEntryOutcome | 'created' | 'posted' | undefined;
  changedId?: string | undefined;
  reviewer?: string | undefined;
  number?: string | null | undefined;
  submitError?: string | undefined;
  /** Opened by Settle balance (T-4214): how closely the pre-filled note met the amount. */
  settle?: SettleArrival | undefined;
}

/**
 * `/sales/credit-notes/:id` (T-1313 D1, D3): the credit note with its actions per permission and review state. A draft
 * or returned note is edited in place with the credit note form; a posted one is read-only and can be cancelled. There
 * is no `/new`: creation starts from a posted invoice.
 */
export function SalesCreditNotePage() {
  const { id } = useParams();
  const { t } = useSalesTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [search, setSearch] = useSearchParams();
  const arrival = (location.state as ArrivalState | null) ?? {};
  const [submittedTo, setSubmittedTo] = useState<string | null>(null);
  const query = useCreditNote(id ?? null);
  const doc = query.data;
  usePageCrumb(doc?.number);

  const statusQuery = useReviewStatus(DOCUMENT_TYPE, id ?? '', doc !== undefined);
  const notReviewable = statusQuery.error instanceof ApiError && statusQuery.error.status === 404;
  const status = statusQuery.data;
  const reviewItem = status?.item ? (status as ReviewStatusView & { item: NonNullable<ReviewStatusView['item']> }) : null;
  const editing = search.get('edit') === '1';
  const setEditing = (on: boolean) => setSearch(on ? { edit: '1' } : {}, { replace: true });

  if (query.error) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('sales:creditNote.what')} />;
  if (!doc || !id) {
    return (
      <PageContainer>
        <PageSkeleton variant="detail" />
      </PageContainer>
    );
  }

  const reload = () => {
    void query.refetch();
    void statusQuery.refetch();
  };
  const statusReady = notReviewable || status !== undefined;
  const editAllowed = doc.status === 'draft' && statusReady && (status === undefined || status.capabilities.editMode !== null);
  const directActionsAllowed = status === undefined || (!status.item && status.capabilities.directPostAllowed);

  if (editing && editAllowed) {
    const stopEditing = () => setEditing(false);
    return (
      <PageContainer>
        <button type="button" onClick={stopEditing} className={BACK_CLASS}>
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          {t('sales:creditNote.backToDocument')}
        </button>
        <PageHeader title={t('sales:creditNote.title.edit')} description={t(`sales:creditNote.description.${doc.creditNoteKind ?? 'return'}`)} />
        <SettlePrefillBanner settle={arrival.settle} />
        <CreditNoteEntry
          key={`${doc.id}-${doc.version}`}
          mode="edit"
          doc={doc}
          directActionsAllowed={directActionsAllowed}
          onDone={(_saved, outcome, extra) => {
            stopEditing();
            reload();
            toast({ tone: 'success', title: t('sales:creditNote.toast.saved') });
            void navigate(creditNotePath(id), { replace: true, state: { outcome, changedId: id, ...extra } satisfies ArrivalState });
          }}
          onCancel={stopEditing}
          onReload={reload}
        />
      </PageContainer>
    );
  }

  const names = {
    item: (itemId: string) => doc.lines.find((l) => l.item.id === itemId)?.item.name,
    godown: (godownId: string) => doc.lines.find((l) => l.godown?.id === godownId)?.godown?.name,
  };
  const shownNumber = arrival.number ?? doc.number;

  return (
    <FadeIn>
    <PageContainer>
      <Link to={CREDIT_NOTES_PATH} state={{ changedId: arrival.changedId ?? id }} className={`${BACK_CLASS} max-md:hidden`}>
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        {t('sales:creditNote.back')}
      </Link>

      <PageHeader
        title={`${t('sales:creditNote.type')} · ${doc.number ?? t('sales:list.draft')}`}
        description={`${doc.customer.name} · ${formatDate(doc.date)}`}
        meta={<SalesStatusChip status={doc.status} review={doc.review} size="md" />}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <RecordHistoryButton entityType="sales_document" entityId={doc.id} hasReviewPanel={Boolean(reviewItem)} />
            <EinvoiceLink doc={doc} />
            <PrintSalesDocument type="credit_note" doc={doc} />
            <Actions
              doc={doc}
              status={status ?? null}
              statusReady={statusReady}
              editAllowed={editAllowed}
              onEdit={() => setEditing(true)}
              onChanged={reload}
              onSubmitted={(reviewer) => setSubmittedTo(reviewer)}
              onNavigate={(to, state) => void navigate(to, state ? { state } : undefined)}
            />
          </div>
        }
      />

      <DocumentSummaryCard
        party={{ name: doc.customerSnapshot.name, gstin: doc.customerSnapshot.gstin }}
        facts={[
          { label: t('sales:invoice.field.number'), value: <DocumentNumber number={doc.number} /> },
          { label: t('sales:creditNote.field.date'), value: <span className="tabular-nums">{formatDate(doc.date)}</span> },
          { label: t('sales:creditNote.field.kind'), value: doc.creditNoteKind ? enumLabel(t, 'creditNoteKind', doc.creditNoteKind) : '—' },
        ]}
        amount={formatMoney(doc.totals.grandTotal)}
      />

      {arrival.outcome === 'created' && arrival.settle ? <SettlePrefillBanner settle={arrival.settle} /> : null}
      {arrival.outcome === 'created' && !arrival.settle ? <Alert tone="success" title={t('sales:creditNote.draftCreated')} /> : null}
      {arrival.outcome === 'edited' ? <Alert tone="success" title={t('sales:invoice.edited')} /> : null}
      <Notices
        submittedTo={reviewItem?.item.state === 'submitted' ? (submittedTo ?? (arrival.outcome === 'submitted' ? (arrival.reviewer ?? '') : null)) : null}
        number={shownNumber}
        submitError={arrival.submitError}
        statusFailed={Boolean(statusQuery.error) && !notReviewable}
        onRetry={() => void statusQuery.refetch()}
        needsReview={doc.status === 'draft' && Boolean(status) && !status?.item && Boolean(status?.capabilities.canSubmit) && !status?.capabilities.directPostAllowed}
        withReviewer={Boolean(reviewItem) && reviewItem?.item.state === 'submitted' && !status?.capabilities.canWithdraw}
      />
      {doc.status === 'draft' ? <SalesIssuesBanner docKind="credit_note" blocking={doc.issues.blocking} warnings={doc.issues.warnings} names={names} /> : null}
      {doc.status === 'voided' ? <Alert tone="warning" title={t('sales:creditNote.cancelled.title')} description={t('sales:creditNote.cancelled.body', { reason: doc.voidReason ?? '' })} /> : null}
      {doc.status === 'discarded' ? <Alert tone="info" title={t('sales:invoice.discarded')} /> : null}

      <div className={reviewItem ? 'grid gap-6 xl:grid-cols-[minmax(0,1fr)_24rem] xl:items-start' : 'flex flex-col gap-6'}>
        <div className="min-w-0">
          <Details doc={doc} />
        </div>
        {reviewItem ? <CreditNoteReviewPanel status={reviewItem} /> : null}
      </div>
    </PageContainer>
    </FadeIn>
  );
}

function Notices({
  submittedTo,
  number,
  submitError,
  statusFailed,
  onRetry,
  needsReview,
  withReviewer,
}: {
  submittedTo: string | null;
  number: string | null;
  submitError: string | undefined;
  statusFailed: boolean;
  onRetry: () => void;
  needsReview: boolean;
  withReviewer: boolean;
}) {
  const { t } = useSalesTranslation();
  return (
    <>
      {submittedTo !== null ? (
        <Alert tone="success" title={number ? t('sales:creditNote.submittedAs', { number, reviewer: submittedTo }) : t('review:page.submitted', { reviewer: submittedTo })} />
      ) : null}
      {submitError ? <Alert tone="warning" title={t('review:page.draftNotSubmitted', { reason: submitError })} /> : null}
      {statusFailed ? (
        <Alert
          tone="warning"
          title={t('review:page.statusError')}
          description={
            <button type="button" onClick={onRetry} className={LINK_CLASS}>
              {t('common:actions.retry')}
            </button>
          }
        />
      ) : null}
      {needsReview ? <Alert tone="info" title={t('review:page.needsReview')} /> : null}
      {withReviewer ? <Alert tone="info" title={t('review:page.withReviewer')} /> : null}
    </>
  );
}

interface ActionsProps {
  doc: SalesDocumentDetail;
  status: ReviewStatusView | null;
  statusReady: boolean;
  editAllowed: boolean;
  onEdit: () => void;
  onChanged: () => void;
  onSubmitted: (reviewer: string) => void;
  onNavigate: (to: string, state?: ArrivalState) => void;
}

function Actions({ doc, status, statusReady, editAllowed, onEdit, onChanged, onSubmitted, onNavigate }: ActionsProps) {
  const { t } = useSalesTranslation();
  const submitMutation = useSubmitForReview();
  const fetchStatus = useFetchReviewStatus();
  const reviewerName = useReviewerName();
  const draft = doc.status === 'draft';
  const posted = doc.status === 'posted';
  const legacy = status === null;
  const practiceControlled = status !== null && postedChangeBlocked(status);

  async function submitInstead() {
    const current = await fetchStatus(DOCUMENT_TYPE, doc.id);
    try {
      const response = await submitMutation.mutateAsync({ documentType: DOCUMENT_TYPE, documentId: doc.id, documentVersion: doc.version });
      const who = reviewerName.ofStatus(current);
      const number = response.item.documentNumber;
      toast({ tone: 'success', title: number ? t('sales:toast.submittedNumbered', { number, reviewer: who }) : t('sales:toast.submitted', { reviewer: who }) });
      onSubmitted(who);
      onChanged();
    } catch (error) {
      toast({ tone: 'danger', title: isReviewConflict(error) ? t('sales:creditNote.toast.stale') : translateApiError(error) });
      onChanged();
      throw error;
    }
  }

  if (!statusReady) return null;
  const discardable = draft && doc.number === null && (legacy || !status.item);
  return (
    <>
      {draft && editAllowed ? (
        <Can permission="sales.edit">
          <Button type="button" variant="outline" onClick={onEdit}>
            <Pencil aria-hidden="true" className="h-4 w-4" />
            {t('sales:actions.edit')}
          </Button>
        </Can>
      ) : null}
      <MoreActions label={t('sales:actions.more')}>
        {discardable ? (
          <div className="contents" data-tone="danger">
            <DiscardSalesDocumentAction doc={doc} type="credit_note" onDiscarded={() => onNavigate(`${CREDIT_NOTES_PATH}?status=draft`)} onStale={onChanged} />
          </div>
        ) : null}
        {posted && !practiceControlled ? (
          <div className="contents" data-tone="danger">
            <VoidSalesDocumentAction type="credit_note" doc={doc} onVoided={onChanged} onStale={onChanged} />
          </div>
        ) : null}
      </MoreActions>
      {draft && !legacy ? (
        <ReviewActions
          status={status}
          documentType={DOCUMENT_TYPE}
          documentId={doc.id}
          documentVersion={doc.version}
          onChanged={onChanged}
          onSubmitted={onSubmitted}
          onDiscarded={() => onNavigate(`${CREDIT_NOTES_PATH}?status=draft`)}
        />
      ) : null}
      {draft && (legacy || (!status.item && status.capabilities.directPostAllowed)) && doc.lines.length > 0 ? (
        <PostSalesDocumentAction type="credit_note" doc={doc} onPosted={onChanged} onStale={onChanged} onSubmitInstead={legacy ? undefined : submitInstead} />
      ) : null}
    </>
  );
}

const TABLE = 'w-full border-collapse text-sm';

function Details({ doc }: { doc: SalesDocumentDetail }) {
  const { t } = useSalesTranslation();
  const dash = '—';
  const inter = doc.taxRegime === 'inter';
  const half = doc.stateHalfLabel === 'UTGST' ? t('sales:totals.utgst') : t('sales:totals.sgst');
  const canSeeLedger = usePermission('accounting.view');
  return (
    <div className="flex flex-col gap-6">
      <SectionCard title={t('sales:summary.details')}>
        <DescriptionList
          items={[
            {
              label: t('sales:creditNote.field.invoice'),
              value: doc.originalInvoice ? (
                <span>
                  <Link to={invoicePath(doc.originalInvoice.id)} className={LINK_CLASS}>
                    {doc.originalInvoice.number ?? t('sales:list.draft')}
                  </Link>
                  <span className="ml-2 text-xs text-text-muted tabular-nums">{formatDate(doc.originalInvoice.date)}</span>
                </span>
              ) : (
                dash
              ),
            },
            { label: t('sales:creditNote.field.reason'), value: doc.reason ?? dash },
            {
              label: t('sales:invoice.field.placeOfSupply'),
              value: (
                <span>
                  {stateName(t, doc.placeOfSupply)} ({doc.placeOfSupply})
                  <span className="ml-2 text-xs text-text-muted">{inter ? t('sales:invoice.regime.inter') : t('sales:invoice.regime.intra')}</span>
                </span>
              ),
            },
            ...(doc.salesLedger && canSeeLedger ? [{ label: t('sales:invoice.field.salesLedger'), value: doc.salesLedger.name }] : []),
            { label: t('sales:invoice.field.createdBy'), value: doc.createdBy.name },
            { label: t('sales:invoice.field.issuedAt'), value: doc.issuedAt ? <span className="tabular-nums">{formatDateTime(doc.issuedAt)}</span> : dash },
          ]}
        />
        {doc.voucher ? (
          <Can permission="accounting.view">
            <div className="mt-3 border-t border-border pt-3 text-sm text-text-muted">
              {t('sales:invoice.links.voucher')}{' '}
              <Link to={`/accounting/vouchers/${doc.voucher.id}`} className={LINK_CLASS}>
                {doc.voucher.number}
              </Link>
            </div>
          </Can>
        ) : null}
      </SectionCard>

      <SectionCard title={t('sales:summary.items')} className="overflow-hidden" bodyClassName="p-0">
        <div className="overflow-x-auto">
        <table className={`${TABLE} min-w-[48rem]`}>
          <caption className="sr-only">{t('sales:creditNote.lines.caption')}</caption>
          <thead className="bg-header text-xs font-semibold text-header-foreground">
            <tr>
              <th scope="col" className="w-10 px-3 py-2 text-center font-medium">
                {t('sales:entry.grid.number')}
              </th>
              <th scope="col" className="px-3 py-2 text-left font-medium">
                {t('sales:entry.grid.item')}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {t('sales:entry.grid.quantity')}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {t('sales:entry.grid.rate')}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {t('sales:entry.grid.taxable')}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {t('sales:entry.grid.gst')}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {inter ? t('sales:totals.igst') : `${t('sales:totals.cgst')} + ${half}`}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {t('sales:entry.grid.total')}
              </th>
            </tr>
          </thead>
          <tbody>
            {doc.lines.map((line) => {
              const tax = sumMoney([line.cgstAmount, line.sgstAmount, line.igstAmount, line.cessAmount]);
              return (
                <tr key={line.id} className="border-t border-border align-top">
                  <td className="px-3 py-2 text-center text-xs tabular-nums text-text-subtle">{line.lineNo}</td>
                  <td className="px-3 py-2">
                    {line.item.name}
                    {line.lineKind === 'value' ? <span className="block text-xs text-text-muted">{t('sales:creditNote.valueLine')}</span> : null}
                    {line.description ? <span className="block text-xs text-text-muted">{line.description}</span> : null}
                    {line.godown ? <span className="block text-xs text-text-subtle">{line.godown.name}</span> : null}
                    <LotList lots={line.lots} />
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{line.quantity ? `${formatQuantity(line.quantity)} ${line.item.unit}` : dash}<FreeGoods line={line} /></td>
                  <td className="px-3 py-2 text-right tabular-nums">{line.rate ? formatRate(line.rate) : dash}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatMoney(line.taxableAmount)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatPercent(line.taxRate.rate)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatMoney(tax)}</td>
                  <td className="px-3 py-2 text-right font-medium tabular-nums">{formatMoney(line.lineTotal)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
      </SectionCard>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        {doc.notes ? (
          <SectionCard title={t('sales:summary.notesTerms')}>
            <div className="flex flex-col gap-3 text-sm">
              <div>
                <p className="font-medium text-text">{t('sales:entry.notes')}</p>
                <p className="whitespace-pre-line text-text-muted">{doc.notes}</p>
              </div>
            </div>
          </SectionCard>
        ) : (
          <div aria-hidden="true" className="hidden lg:block" />
        )}
        <SalesTotalsPanel totals={doc.totals} regime={doc.taxRegime} stateHalfLabel={doc.stateHalfLabel} breakup={doc.breakup} />
      </div>
    </div>
  );
}
