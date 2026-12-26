import type { ReviewStatusView, SalesDocumentDetail, SalesIssue } from '@books/shared';
import { ArrowLeft, Pencil } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';

import { SalesDocumentDetails, SalesDocumentSummary } from './SalesDocumentDetails.js';
import { KIND_KEY } from './salesDocumentKind.js';
import { SalesDocumentReviewPanel } from './SalesDocumentReviewPanel.js';
import { isReviewConflict, postedChangeBlocked, useFetchReviewStatus, useReviewStatus, useReviewerName } from '../../entities/review-item/index.js';
import { EwayBillLink, PackingListLink, SalesIssuesBanner, SalesStatusChip, salesDocumentPath, salesListPath, useSalesDocument } from '../../entities/sales-document/index.js';
import { CloseSalesOrderActions } from '../../features/close-sales-order/index.js';
import { ConvertSalesDocumentActions } from '../../features/convert-sales-document/index.js';
import { DiscardSalesDocumentAction } from '../../features/discard-sales-document/index.js';
import { IssueSalesDocumentAction } from '../../features/issue-sales-document/index.js';
import { PrintSalesDocument } from '../../features/print-sales-document/index.js';
import { QuotationOutcomeActions } from '../../features/set-quotation-outcome/index.js';
import { useSubmitForReview } from '../../features/submit-for-review/index.js';
import { VoidSalesDocumentAction } from '../../features/void-sales-document/index.js';
import { ApiError } from '../../shared/api/client.js';
import type { SalesOrderLikeType } from '../../shared/api/sales.js';
import { translateApiError, useSalesTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { usePageCrumb } from '../../shared/lib/page-crumb.js';
import { Alert, ApiErrorState, Button, Can, FadeIn, MoreActions, PageContainer, PageHeader, PageSkeleton, toast } from '../../shared/ui/index.js';
import { ReviewActions } from '../../widgets/review-panel/index.js';
import { SalesDocumentEntry } from '../../widgets/sales-document-entry/index.js';
import type { SalesEntryExtra, SalesEntryOutcome } from '../../widgets/sales-document-entry/index.js';

const LINK_CLASS = 'font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const BACK_CLASS =
  'inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

interface ArrivalState {
  warnings?: SalesIssue[] | undefined;
  outcome?: SalesEntryOutcome | undefined;
  changedId?: string | undefined;
  reviewer?: string | undefined;
  number?: string | null | undefined;
  submitError?: string | undefined;
  /** Set on a draft made by a conversion: the page says where its lines came from. */
  converted?: boolean | undefined;
}

/**
 * `/sales/{quotations|proformas|orders|challans}/new` and `/:id` (T-1312 D1, D3, D4): the entry form for a new document, or the
 * document with its actions per permission, state and review state. One implementation for the three types; the
 * routes pass the type. A draft or returned document is edited in place; an issued one is cancelled and re-issued,
 * never edited (T-1304 D2).
 */
export function SalesDocumentPage({ type, gate }: { type: SalesOrderLikeType; gate: (children: ReactNode) => ReactNode }) {
  const { id } = useParams();
  return id ? <ViewDocument type={type} id={id} /> : <>{gate(<NewDocument type={type} />)}</>;
}

function useArrivalNavigate(type: SalesOrderLikeType) {
  const navigate = useNavigate();
  return (doc: SalesDocumentDetail, outcome: SalesEntryOutcome, extra?: SalesEntryExtra) => {
    void navigate(salesDocumentPath(type, doc.id), { state: { outcome, changedId: doc.id, ...extra } satisfies ArrivalState });
  };
}

function NewDocument({ type }: { type: SalesOrderLikeType }) {
  const { t } = useSalesTranslation();
  const k = KIND_KEY[type];
  const navigate = useNavigate();
  const done = useArrivalNavigate(type);
  return (
    <PageContainer>
      <Link to={salesListPath(type)} className={`${BACK_CLASS} max-md:hidden`}>
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        {t(`sales:${k}.back`)}
      </Link>
      <PageHeader title={t(`sales:${k}.title.new`)} description={t(`sales:${k}.description.new`)} />
      <SalesDocumentEntry type={type} mode="create" onDone={done} onCancel={() => void navigate(salesListPath(type))} />
    </PageContainer>
  );
}

function ViewDocument({ type, id }: { type: SalesOrderLikeType; id: string }) {
  const { t } = useSalesTranslation();
  const k = KIND_KEY[type];
  const navigate = useNavigate();
  const location = useLocation();
  const [search, setSearch] = useSearchParams();
  const arrival = (location.state as ArrivalState | null) ?? {};
  const [submittedTo, setSubmittedTo] = useState<string | null>(null);
  const query = useSalesDocument(type, id);
  const doc = query.data;
  usePageCrumb(doc?.number);

  const statusQuery = useReviewStatus(type, id, doc !== undefined);
  // A 404 means the document is not reviewable after all: fall back to the plain actions.
  const notReviewable = statusQuery.error instanceof ApiError && statusQuery.error.status === 404;
  const status = statusQuery.data;
  const reviewItem = status?.item ? (status as ReviewStatusView & { item: NonNullable<ReviewStatusView['item']> }) : null;
  const editing = search.get('edit') === '1';
  const setEditing = (on: boolean) => setSearch(on ? { edit: '1' } : {}, { replace: true });

  if (query.error) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t(`sales:${k}.what`)} />;
  if (!doc) {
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
  // Read-only for the author while the document is with the reviewer (`editMode` null); the server enforces it too.
  const editAllowed = doc.status === 'draft' && statusReady && (status === undefined || status.capabilities.editMode !== null);
  // A draft that already has a review item is issued or submitted through the review actions only (T-1311 D6).
  const directActionsAllowed = status === undefined || (!status.item && status.capabilities.directPostAllowed);

  if (editing && editAllowed) {
    const stopEditing = () => setEditing(false);
    return (
      <PageContainer>
        <button type="button" onClick={stopEditing} className={BACK_CLASS}>
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          {t(`sales:${k}.backToDocument`)}
        </button>
        <PageHeader title={t(`sales:${k}.title.edit`)} description={t(`sales:${k}.description.edit`)} />
        <SalesDocumentEntry
          type={type}
          mode="edit"
          directActionsAllowed={directActionsAllowed}
          doc={doc}
          onDone={(_saved, outcome, extra) => {
            stopEditing();
            reload();
            toast({ tone: 'success', title: t(`sales:${k}.toast.saved`) });
            void navigate(salesDocumentPath(type, id), { replace: true, state: { outcome, changedId: id, ...extra } satisfies ArrivalState });
          }}
          onCancel={stopEditing}
          onReload={reload}
        />
      </PageContainer>
    );
  }

  const names = {
    item: (itemId: string) => doc.lines.find((l) => l.item.id === itemId)?.item.name,
    godown: (godownId: string) => doc.lines.find((l) => l.godown?.id === godownId)?.godown?.name ?? (doc.godown?.id === godownId ? doc.godown.name : undefined),
  };
  const shownNumber = arrival.number ?? doc.number;

  return (
    <FadeIn>
    <PageContainer>
      <Link to={salesListPath(type)} state={{ changedId: arrival.changedId ?? id }} className={`${BACK_CLASS} max-md:hidden`}>
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        {t(`sales:${k}.back`)}
      </Link>

      <PageHeader
        title={`${t(`sales:${k}.type`)} · ${doc.number ?? t('sales:list.draft')}`}
        description={`${doc.customer.name} · ${formatDate(doc.date)}`}
        meta={<SalesStatusChip status={doc.status} review={doc.review} size="md" />}
        actions={
          <div className="flex flex-wrap items-center gap-2">
          <EwayBillLink doc={doc} />
          <PackingListLink doc={doc} />
          <PrintSalesDocument type={type} doc={doc} />
          <Actions
            type={type}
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

      <SalesDocumentSummary doc={doc} type={type} />

      {arrival.outcome === 'issued' && doc.status === 'issued' && doc.number ? <Alert tone="success" title={t(`sales:${k}.issuedAs`, { number: doc.number })} /> : null}
      {arrival.outcome === 'draft' && arrival.converted ? <Alert tone="success" title={t('sales:convert.draftMade')} /> : null}
      {arrival.outcome === 'draft' && !arrival.converted ? <Alert tone="success" title={t('sales:invoice.draftSaved')} /> : null}
      {arrival.outcome === 'edited' ? <Alert tone="success" title={t('sales:invoice.edited')} /> : null}
      <ReviewNotices
        submittedTo={reviewItem?.item.state === 'submitted' ? (submittedTo ?? (arrival.outcome === 'submitted' ? (arrival.reviewer ?? '') : null)) : null}
        number={shownNumber}
        submitError={arrival.submitError}
        statusFailed={Boolean(statusQuery.error) && !notReviewable}
        onRetry={() => void statusQuery.refetch()}
        needsReview={doc.status === 'draft' && Boolean(status) && !status?.item && Boolean(status?.capabilities.canSubmit) && !status?.capabilities.directPostAllowed}
        withReviewer={Boolean(reviewItem) && reviewItem?.item.state === 'submitted' && !status?.capabilities.canWithdraw}
      />
      {arrival.outcome === 'issued' && doc.status === 'issued' && arrival.warnings && arrival.warnings.length > 0 ? <SalesIssuesBanner warnings={arrival.warnings} names={names} /> : null}
      {doc.status === 'draft' || doc.status === 'issued' ? <SalesIssuesBanner blocking={doc.issues.blocking} warnings={doc.issues.warnings} names={names} /> : null}
      {doc.status === 'voided' ? <Alert tone="warning" title={t(`sales:${k}.cancelled.title`)} description={t(`sales:${k}.cancelled.body`, { reason: doc.voidReason ?? '' })} /> : null}
      {doc.status === 'discarded' ? <Alert tone="info" title={t('sales:invoice.discarded')} /> : null}
      {type === 'sales_order' && doc.status === 'issued' && doc.closedAt ? (
        <Alert tone="info" title={t('sales:order.closedNotice')} description={doc.closeReason ?? undefined} />
      ) : null}

      <div className={reviewItem ? 'grid gap-6 xl:grid-cols-[minmax(0,1fr)_24rem] xl:items-start' : 'flex flex-col gap-6'}>
        <div className="min-w-0">
          <SalesDocumentDetails doc={doc} type={type} />
        </div>
        {reviewItem ? <SalesDocumentReviewPanel status={reviewItem} /> : null}
      </div>
    </PageContainer>
    </FadeIn>
  );
}

interface ReviewNoticesProps {
  submittedTo: string | null;
  number: string | null;
  submitError: string | undefined;
  statusFailed: boolean;
  onRetry: () => void;
  needsReview: boolean;
  withReviewer: boolean;
}

/** The review-related banners of the document page, in the review namespace's words (shared with the voucher page). */
function ReviewNotices({ submittedTo, number, submitError, statusFailed, onRetry, needsReview, withReviewer }: ReviewNoticesProps) {
  const { t } = useSalesTranslation();
  return (
    <>
      {submittedTo !== null ? (
        <Alert tone="success" title={number ? t('sales:invoice.submittedAs', { number, reviewer: submittedTo }) : t('review:page.submitted', { reviewer: submittedTo })} />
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
  type: SalesOrderLikeType;
  doc: SalesDocumentDetail;
  status: ReviewStatusView | null;
  statusReady: boolean;
  editAllowed: boolean;
  onEdit: () => void;
  onChanged: () => void;
  onSubmitted: (reviewer: string) => void;
  onNavigate: (to: string, state?: ArrivalState) => void;
}

function Actions({ type, doc, status, statusReady, editAllowed, onEdit, onChanged, onSubmitted, onNavigate }: ActionsProps) {
  const { t } = useSalesTranslation();
  const k = KIND_KEY[type];
  const submitMutation = useSubmitForReview();
  const fetchStatus = useFetchReviewStatus();
  const reviewerName = useReviewerName();
  const draft = doc.status === 'draft';
  const issued = doc.status === 'issued';
  const legacy = status === null;
  // Under practice review the accounting firm controls an issued document: cancel is not offered (T-1005 / Q-REV-19 A).
  const practiceControlled = status !== null && postedChangeBlocked(status);

  /** Review turned out to be on: submit this draft instead of issuing it. */
  async function submitInstead() {
    const current = await fetchStatus(type, doc.id);
    try {
      const response = await submitMutation.mutateAsync({ documentType: type, documentId: doc.id, documentVersion: doc.version });
      const who = reviewerName.ofStatus(current);
      const number = response.item.documentNumber;
      toast({ tone: 'success', title: number ? t('sales:toast.submittedNumbered', { number, reviewer: who }) : t('sales:toast.submitted', { reviewer: who }) });
      onSubmitted(who);
      onChanged();
    } catch (error) {
      toast({ tone: 'danger', title: isReviewConflict(error) ? t(`sales:${k}.toast.stale`) : translateApiError(error) });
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
      {/* Secondary and destructive actions live behind "More"; the page's one next action stays visible, last. */}
      <MoreActions label={t('sales:actions.more')}>
        {issued && type === 'quotation' ? <QuotationOutcomeActions doc={doc} onChanged={onChanged} /> : null}
        {issued && type === 'sales_order' ? <CloseSalesOrderActions doc={doc} onChanged={onChanged} /> : null}
        {/* Only an unnumbered draft with no review item can be discarded here; a numbered one is abandoned through review. */}
        {discardable ? (
          <div className="contents" data-tone="danger">
            <DiscardSalesDocumentAction doc={doc} type={type} onDiscarded={() => onNavigate(`${salesListPath(type)}?status=draft`)} onStale={onChanged} />
          </div>
        ) : null}
        {issued && !practiceControlled ? (
          <div className="contents" data-tone="danger">
            <VoidSalesDocumentAction doc={doc} type={type} onVoided={onChanged} onStale={onChanged} />
          </div>
        ) : null}
      </MoreActions>
      {draft && !legacy ? (
        <ReviewActions
          status={status}
          documentType={type}
          documentId={doc.id}
          documentVersion={doc.version}
          onChanged={onChanged}
          onSubmitted={onSubmitted}
          onDiscarded={() => onNavigate(`${salesListPath(type)}?status=draft`)}
        />
      ) : null}
      {draft && (legacy || (!status.item && status.capabilities.directPostAllowed)) && doc.lines.length > 0 ? (
        <IssueSalesDocumentAction type={type} doc={doc} onIssued={onChanged} onStale={onChanged} onSubmitInstead={legacy ? undefined : submitInstead} />
      ) : null}
      {issued ? (
        <ConvertSalesDocumentActions
          doc={doc}
          onConverted={(result) =>
            onNavigate(salesDocumentPath(result.document.docType === 'sales_invoice' ? 'sales_invoice' : (result.document.docType as SalesOrderLikeType), result.document.id), {
              outcome: 'draft',
              changedId: result.document.id,
              converted: true,
              warnings: result.warnings,
            })
          }
        />
      ) : null}
    </>
  );
}
