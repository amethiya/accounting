import type { PurchaseDocumentDetail, PurchaseIssue, ReviewStatusView } from '@books/shared';
import { ArrowLeft, Pencil } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';

import { PurchaseBillReviewPanel } from './PurchaseBillReviewPanel.js';
import { SettlementStatusChip, useSettlements } from '../../entities/banking-document/index.js';
import {
  BILLS_PATH,
  DocumentNumber,
  ItcChip,
  PurchaseIssuesBanner,
  PurchaseStatusChip,
  PurchaseSummaryCard,
  PurchaseTotalsPanel,
  RcmBadge,
  billPath,
  debitNotePath,
  orderPath,
  purchaseSuggestion,
  usePurchaseDocument,
} from '../../entities/purchase-document/index.js';
import { isReviewConflict, postedChangeBlocked, useFetchReviewStatus, useReviewStatus, useReviewerName } from '../../entities/review-item/index.js';
import { CreateDebitNoteAction } from '../../features/create-debit-note/index.js';
import { DiscardPurchaseDocumentAction } from '../../features/discard-purchase-document/index.js';
import { PostPurchaseDocumentAction } from '../../features/post-purchase-document/index.js';
import { PrintPurchaseDocument } from '../../features/print-purchase-document/index.js';
import { RecordDocumentPaymentAction } from '../../features/record-document-payment/index.js';
import { useSubmitForReview } from '../../features/submit-for-review/index.js';
import { VoidPurchaseDocumentAction } from '../../features/void-purchase-document/index.js';
import { ApiError } from '../../shared/api/client.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { stateName, translateApiError, usePurchaseTranslation } from '../../shared/i18n/index.js';
import { formatDate, formatDateTime } from '../../shared/lib/dates.js';
import { formatMoney, formatPercent, formatQuantity, formatRate, isPositiveMoney, sumMoney } from '../../shared/lib/money.js';
import { usePageCrumb } from '../../shared/lib/page-crumb.js';
import { Alert, ApiErrorState, Button, Can, DescriptionList, FreeGoods, FadeIn, LotList, MoreActions, PageContainer, PageHeader, PageSkeleton, SectionCard, StatusChip, toast } from '../../shared/ui/index.js';
import { useAiFill } from '../../widgets/ai-bill-fill/index.js';
import { DocumentPaymentsPanel } from '../../widgets/document-payments-panel/index.js';
import { PurchaseAttachmentsPane } from '../../widgets/purchase-attachments/index.js';
import { PurchaseDocumentEntry } from '../../widgets/purchase-document-entry/index.js';
import type { PurchaseEntryExtra, PurchaseEntryOutcome } from '../../widgets/purchase-document-entry/index.js';
import { RecordHistoryButton } from '../../widgets/record-history/index.js';
import { ReviewActions } from '../../widgets/review-panel/index.js';

const LINK_CLASS = 'font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const BACK_CLASS =
  'inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const DOCUMENT_TYPE = 'purchase_bill';

interface ArrivalState {
  warnings?: PurchaseIssue[] | undefined;
  outcome?: PurchaseEntryOutcome | undefined;
  changedId?: string | undefined;
  reviewer?: string | undefined;
  number?: string | null | undefined;
  submitError?: string | undefined;
}

/**
 * `/purchase/bills/new` and `/purchase/bills/:id` (T-1411 D1): the entry form for a new bill, or the bill with its actions
 * per permission and review state. A draft or returned bill is edited in place.
 */
export function PurchaseBillPage() {
  const { id } = useParams();
  return id ? <ViewBill id={id} /> : <NewBill />;
}

function useArrivalNavigate() {
  const navigate = useNavigate();
  return (doc: PurchaseDocumentDetail, outcome: PurchaseEntryOutcome, extra?: PurchaseEntryExtra) => {
    void navigate(billPath(doc.id), {
      state: { outcome, changedId: doc.id, ...extra } satisfies ArrivalState,
    });
  };
}

function NewBill() {
  const { t } = usePurchaseTranslation();
  const navigate = useNavigate();
  const done = useArrivalNavigate();
  const fill = useAiFill('purchase', purchaseSuggestion);
  return (
    <PageContainer>
      <Link to={BILLS_PATH} className={`${BACK_CLASS} max-md:hidden`}>
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        {t('purchase:bill.back')}
      </Link>
      <PageHeader title={t('purchase:entry.title.new')} description={t('purchase:entry.description.new')} />
      <p className="text-sm text-text-muted">{t('purchase:attachments.createHint')}</p>
      {fill.panel}
      <PurchaseDocumentEntry
        key={fill.key}
        mode="create"
        suggestion={fill.suggestion}
        onDone={(...saved) => {
          fill.accept();
          done(...saved);
        }}
        onCancel={() => void navigate(BILLS_PATH)}
      />
    </PageContainer>
  );
}

function ViewBill({ id }: { id: string }) {
  const { t } = usePurchaseTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [search, setSearch] = useSearchParams();
  const arrival = (location.state as ArrivalState | null) ?? {};
  const [submittedTo, setSubmittedTo] = useState<string | null>(null);
  const query = usePurchaseDocument('purchase_bill', id);
  const doc = query.data;
  usePageCrumb(doc?.number);

  const statusQuery = useReviewStatus(DOCUMENT_TYPE, id, doc !== undefined);
  // A 404 means the document is not reviewable after all: fall back to the plain actions.
  const notReviewable = statusQuery.error instanceof ApiError && statusQuery.error.status === 404;
  const status = statusQuery.data;
  const reviewItem = status?.item ? (status as ReviewStatusView & { item: NonNullable<ReviewStatusView['item']> }) : null;
  const editing = search.get('edit') === '1';
  const setEditing = (on: boolean) => setSearch(on ? { edit: '1' } : {}, { replace: true });

  if (query.error) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('purchase:bill.what')} />;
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
  // A draft that already has a review item is posted or submitted through the review actions only (T-1411 D6).
  const directActionsAllowed = status === undefined || (!status.item && status.capabilities.directPostAllowed);

  if (editing && editAllowed) {
    const stopEditing = () => setEditing(false);
    return (
      <PageContainer>
        <button type="button" onClick={stopEditing} className={BACK_CLASS}>
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          {t('purchase:bill.backToDocument')}
        </button>
        <PageHeader title={t('purchase:entry.title.edit')} description={t('purchase:entry.description.edit')} />
        <PurchaseDocumentEntry
          mode="edit"
          directActionsAllowed={directActionsAllowed}
          doc={doc}
          onDone={(_saved, outcome, extra) => {
            stopEditing();
            reload();
            toast({ tone: 'success', title: t('purchase:toast.saved') });
            void navigate(billPath(id), {
              replace: true,
              state: { outcome, changedId: id, ...extra } satisfies ArrivalState,
            });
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
  // T-4216 D2: the arrival banners describe a draft; once it is posted, submitted or discarded they are stale.
  const submittedNow = submittedTo !== null || reviewItem?.item.state === 'submitted';
  const stillDraft = doc.status === 'draft' && !submittedNow;

  return (
    <FadeIn>
    <PageContainer>
      <Link to={BILLS_PATH} state={{ changedId: arrival.changedId ?? id }} className={`${BACK_CLASS} max-md:hidden`}>
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        {t('purchase:bill.back')}
      </Link>

      <PageHeader
        title={`${t('purchase:bill.type')} · ${doc.number ?? t('purchase:list.draft')}`}
        description={`${doc.supplier.name} · ${formatDate(doc.date)}`}
        meta={<PurchaseStatusChip status={doc.status} review={doc.review} size="md" />}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <PrintPurchaseDocument type="purchase_bill" doc={doc} />
            <RecordHistoryButton entityType="purchase_document" entityId={doc.id} hasReviewPanel={Boolean(reviewItem)} />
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

      <BillSummary doc={doc} />

      {arrival.outcome === 'posted' && doc.status === 'posted' && doc.number ? <Alert tone="success" title={t('purchase:bill.postedAs', { number: doc.number })} /> : null}
      {arrival.outcome === 'draft' && stillDraft ? <Alert tone="success" title={t('purchase:bill.draftSaved')} /> : null}
      {arrival.outcome === 'edited' && stillDraft ? <Alert tone="success" title={t('purchase:bill.edited')} /> : null}
      <ReviewNotices
        submittedTo={reviewItem?.item.state === 'submitted' ? (submittedTo ?? (arrival.outcome === 'submitted' ? (arrival.reviewer ?? '') : null)) : null}
        number={shownNumber}
        submitError={arrival.submitError}
        statusFailed={Boolean(statusQuery.error) && !notReviewable}
        onRetry={() => void statusQuery.refetch()}
        needsReview={doc.status === 'draft' && Boolean(status) && !status?.item && Boolean(status?.capabilities.canSubmit) && !status?.capabilities.directPostAllowed}
        withReviewer={Boolean(reviewItem) && reviewItem?.item.state === 'submitted' && !status?.capabilities.canWithdraw}
      />
      {arrival.outcome === 'posted' && doc.status === 'posted' && arrival.warnings && arrival.warnings.length > 0 ? (
        <PurchaseIssuesBanner warnings={arrival.warnings} names={names} />
      ) : null}
      {doc.status === 'draft' || doc.status === 'issued' ? <PurchaseIssuesBanner blocking={doc.issues.blocking} warnings={doc.issues.warnings} names={names} /> : null}
      {doc.status === 'voided' ? (
        <Alert tone="warning" title={t('purchase:bill.cancelled.title')} description={t('purchase:bill.cancelled.body', { reason: doc.voidReason ?? '' })} />
      ) : null}
      {doc.status === 'discarded' ? <Alert tone="info" title={t('purchase:bill.discarded')} /> : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_24rem] xl:items-start">
        <div className="min-w-0">
          <Details doc={doc} />
        </div>
        <Can permission="purchase.view">
          <div className="flex min-w-0 flex-col gap-4">
            <PurchaseAttachmentsPane documentId={doc.id} documentStatus={doc.status} collapsible />
            {doc.status === 'posted' ? <DocumentPaymentsPanel targetType="purchase_bill" targetId={doc.id} party={{ id: doc.supplier.id, name: doc.supplier.name }} /> : null}
            {reviewItem ? <PurchaseBillReviewPanel status={reviewItem} /> : null}
          </div>
        </Can>
      </div>
    </PageContainer>
    </FadeIn>
  );
}

/** The header card: supplier and GSTIN, the supplier's bill number and dates, ITC and RCM facts, the amount and, once posted, what is still due. */
function BillSummary({ doc }: { doc: PurchaseDocumentDetail }) {
  const { t } = usePurchaseTranslation();
  const canView = usePermission('purchase.view');
  const view = useSettlements('purchase_bill', [doc.id], doc.status === 'posted' && canView).data?.get(doc.id);
  const snap = doc.supplierSnapshot;
  // ITC and reverse-charge facts come from the saved totals and lines, as server decimal strings (no number parsing).
  const hasRcm = doc.lines.some((l) => l.reverseCharge);
  return (
    <PurchaseSummaryCard
      party={{ name: snap.name, gstin: snap.gstin }}
      facts={[
        { label: t('purchase:bill.field.number'), value: <DocumentNumber number={doc.number} underReview={doc.review?.state === 'submitted' || doc.review?.state === 'returned'} /> },
        { label: t('purchase:bill.field.supplierBillNumber'), value: <span className="tabular-nums">{doc.supplierBillNumber ?? '—'}</span> },
        { label: t('purchase:bill.field.supplierBillDate'), value: doc.supplierBillDate ? <span className="tabular-nums">{formatDate(doc.supplierBillDate)}</span> : '—' },
        { label: t('purchase:bill.field.date'), value: <span className="tabular-nums">{formatDate(doc.date)}</span> },
        { label: t('purchase:bill.field.dueDate'), value: doc.dueDate ? <span className="tabular-nums">{formatDate(doc.dueDate)}</span> : '—' },
      ]}
      amount={formatMoney(doc.totals.grandTotal)}
      meta={
        <>
          <StatusChip tone={isPositiveMoney(doc.totals.itcTotal) ? 'success' : 'neutral'}>
            {t('purchase:summary.itc')} {formatMoney(doc.totals.itcTotal)}
          </StatusChip>
          {hasRcm ? <RcmBadge /> : null}
        </>
      }
      settlement={
        view ? (
          <>
            <SettlementStatusChip status={view.status} />
            {isPositiveMoney(view.balance) ? (
              <span className="text-sm tabular-nums text-text-muted">
                {t('purchase:summary.balanceDue')} <span className="font-medium text-text">{formatMoney(view.balance)}</span>
              </span>
            ) : null}
          </>
        ) : undefined
      }
    />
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
  const { t } = usePurchaseTranslation();
  return (
    <>
      {submittedTo !== null ? (
        <Alert tone="success" title={number ? t('purchase:bill.submittedAs', { number, reviewer: submittedTo }) : t('review:page.submitted', { reviewer: submittedTo })} />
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
  doc: PurchaseDocumentDetail;
  status: ReviewStatusView | null;
  statusReady: boolean;
  editAllowed: boolean;
  onEdit: () => void;
  onChanged: () => void;
  onSubmitted: (reviewer: string) => void;
  onNavigate: (to: string, state?: ArrivalState | { outcome: 'created'; changedId: string }) => void;
}

function Actions({ doc, status, statusReady, editAllowed, onEdit, onChanged, onSubmitted, onNavigate }: ActionsProps) {
  const { t } = usePurchaseTranslation();
  const submitMutation = useSubmitForReview();
  const fetchStatus = useFetchReviewStatus();
  const reviewerName = useReviewerName();
  const draft = doc.status === 'draft';
  const posted = doc.status === 'posted';
  const legacy = status === null;
  // Under practice review the accounting firm controls a posted document: cancel is not offered (T-1005 / Q-REV-19 A).
  const practiceControlled = status !== null && postedChangeBlocked(status);

  /** Review turned out to be on: submit this draft instead of posting it. */
  async function submitInstead() {
    const current = await fetchStatus(DOCUMENT_TYPE, doc.id);
    try {
      const response = await submitMutation.mutateAsync({
        documentType: DOCUMENT_TYPE,
        documentId: doc.id,
        documentVersion: doc.version,
      });
      const who = reviewerName.ofStatus(current);
      const number = response.item.documentNumber;
      toast({
        tone: 'success',
        title: number ? t('purchase:toast.submittedNumbered', { number, reviewer: who }) : t('purchase:toast.submitted', { reviewer: who }),
      });
      onSubmitted(who);
      onChanged();
    } catch (error) {
      toast({
        tone: 'danger',
        title: isReviewConflict(error) ? t('purchase:toast.stale') : translateApiError(error),
      });
      onChanged();
      throw error;
    }
  }

  if (!statusReady) return null;
  const discardable = draft && doc.number === null && (legacy || !status.item);
  return (
    <>
      {draft && editAllowed ? (
        <Can permission="purchase.edit">
          <Button type="button" variant="outline" onClick={onEdit}>
            <Pencil aria-hidden="true" className="h-4 w-4" />
            {t('purchase:actions.edit')}
          </Button>
        </Can>
      ) : null}
      {/* Secondary and destructive actions live behind "More"; the page's one next action stays visible, last. */}
      <MoreActions label={t('purchase:actions.more')}>
        {/* A debit note starts from a posted bill: goods back to the supplier or a value adjustment (T-1414 D1). */}
        {posted ? <CreateDebitNoteAction bill={doc} onCreated={(result) => onNavigate(debitNotePath(result.document.id), { outcome: 'created', changedId: result.document.id })} /> : null}
        {/* Only an unnumbered draft with no review item can be discarded here; a numbered one is abandoned through review. */}
        {discardable ? (
          <div className="contents" data-tone="danger">
            <DiscardPurchaseDocumentAction doc={doc} onDiscarded={() => onNavigate(`${BILLS_PATH}?status=draft`)} onStale={onChanged} />
          </div>
        ) : null}
        {posted && !practiceControlled ? (
          <div className="contents" data-tone="danger">
            <VoidPurchaseDocumentAction doc={doc} onVoided={onChanged} onStale={onChanged} />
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
          onDiscarded={() => onNavigate(`${BILLS_PATH}?status=draft`)}
        />
      ) : null}
      {draft && (legacy || (!status.item && status.capabilities.directPostAllowed)) && doc.lines.length > 0 ? (
        <PostPurchaseDocumentAction doc={doc} onPosted={onChanged} onStale={onChanged} onSubmitInstead={legacy ? undefined : submitInstead} />
      ) : null}
      {posted ? <RecordDocumentPaymentAction targetType="purchase_bill" targetId={doc.id} partyId={doc.supplier.id} variant="primary" /> : null}
    </>
  );
}

const TABLE = 'w-full border-collapse text-sm';

function Details({ doc }: { doc: PurchaseDocumentDetail }) {
  const { t } = usePurchaseTranslation();
  const dash = '—';
  const half = doc.stateHalfLabel === 'UTGST' ? t('purchase:totals.utgst') : t('purchase:totals.sgst');
  const inter = doc.taxRegime === 'inter';
  const snap = doc.supplierSnapshot;
  // The ledger's name is accounting detail: shown to holders of `accounting.view` only (as the entry form does).
  const canSeeLedger = usePermission('accounting.view');
  // Returned and Debited only mean something once the bill is posted (T-1414 D3).
  const posted = doc.status === 'posted';
  return (
    <div className="flex flex-col gap-6">
      <SectionCard title={t('purchase:summary.details')}>
        <DescriptionList
          items={[
            ...(snap.address ? [{ label: t('purchase:bill.field.supplier'), value: <span className="whitespace-pre-line">{snap.address}</span> }] : []),
            {
              label: t('purchase:bill.field.placeOfSupply'),
              value: (
                <span>
                  {stateName(t, doc.placeOfSupply)} ({doc.placeOfSupply})
                  <span className="ml-2 text-xs text-text-muted">{inter ? t('purchase:bill.regime.inter') : t('purchase:bill.regime.intra')}</span>
                </span>
              ),
            },
            {
              label: t('purchase:bill.field.pricesIncludeTax'),
              value: doc.pricesIncludeTax ? t('purchase:bill.yes') : t('purchase:bill.no'),
            },
            ...(doc.supplierBillTotal
              ? [
                  {
                    label: t('purchase:bill.field.supplierBillTotal'),
                    value: <span className="tabular-nums">{formatMoney(doc.supplierBillTotal)}</span>,
                  },
                ]
              : []),
            ...(doc.purchaseLedger && canSeeLedger ? [{ label: t('purchase:bill.field.purchaseLedger'), value: doc.purchaseLedger.name }] : []),
            ...(doc.godown ? [{ label: t('purchase:bill.field.godown'), value: doc.godown.name }] : []),
            { label: t('purchase:bill.field.createdBy'), value: doc.createdBy.name },
            {
              label: t('purchase:bill.field.issuedAt'),
              value: doc.issuedAt ? <span className="tabular-nums">{formatDateTime(doc.issuedAt)}</span> : dash,
            },
          ]}
        />
        <Links doc={doc} />
      </SectionCard>

      <SectionCard title={t('purchase:summary.items')} className="overflow-hidden" bodyClassName="p-0">
        <div className="overflow-x-auto">
        <table className={`${TABLE} min-w-[72rem]`}>
          <caption className="sr-only">{t('purchase:bill.lines.caption')}</caption>
          <thead className="bg-header text-xs font-semibold text-header-foreground">
            <tr>
              <th scope="col" className="w-10 px-3 py-2 text-center font-medium">
                {t('purchase:entry.grid.number')}
              </th>
              <th scope="col" className="px-3 py-2 text-left font-medium">
                {t('purchase:entry.grid.item')}
              </th>
              <th scope="col" className="px-3 py-2 text-left font-medium">
                {t('purchase:entry.grid.hsn')}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {t('purchase:entry.grid.quantity')}
              </th>
              {posted ? (
                <>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    {t('purchase:debitNote.grid.returned')}
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    {t('purchase:debitNote.grid.debited')}
                  </th>
                </>
              ) : null}
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {t('purchase:entry.grid.rate')}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {t('purchase:entry.grid.discount')}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {t('purchase:entry.grid.taxable')}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {t('purchase:entry.grid.gst')}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {inter ? t('purchase:totals.igst') : `${t('purchase:totals.cgst')} + ${half}`}
              </th>
              <th scope="col" className="px-3 py-2 text-left font-medium">
                {t('purchase:entry.grid.itc')}
              </th>
              <th scope="col" className="px-3 py-2 text-left font-medium">
                {t('purchase:entry.grid.rcm')}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {t('purchase:entry.grid.total')}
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
                    <Link to={`/inventory/stock/${line.item.id}`} className={LINK_CLASS}>
                      {line.item.name}
                    </Link>
                    {line.description ? <span className="block text-xs text-text-muted">{line.description}</span> : null}
                    {line.source ? (
                      <span className="block text-xs text-text-muted" data-testid={`line-source-${line.lineNo}`}>
                        {line.source.docType === 'purchase_order' ? (
                          <Link to={orderPath(line.source.documentId)} className={LINK_CLASS}>
                            {t('purchase:entry.grid.fromSource', {
                              number: line.source.number ?? t('purchase:list.draft'),
                            })}
                          </Link>
                        ) : (
                          t('purchase:entry.grid.fromSource', {
                            number: line.source.number ?? t('purchase:list.draft'),
                          })
                        )}
                      </span>
                    ) : null}
                    {line.godown ? <span className="block text-xs text-text-subtle">{line.godown.name}</span> : null}
                    <LotList lots={line.lots} />
                  </td>
                  <td className="px-3 py-2 tabular-nums">{line.hsnCode ?? dash}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{line.quantity ? `${formatQuantity(line.quantity)} ${line.item.unit}` : dash}<FreeGoods line={line} /></td>
                  {posted ? (
                    <>
                      <td className="px-3 py-2 text-right tabular-nums" data-testid={`line-returned-${line.lineNo}`}>
                        {line.quantity ? formatQuantity(line.returnedQuantity ?? '0') : dash}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums" data-testid={`line-debited-${line.lineNo}`}>
                        {formatMoney(line.debitedTaxable ?? '0')}
                      </td>
                    </>
                  ) : null}
                  <td className="px-3 py-2 text-right tabular-nums">{line.rate ? formatRate(line.rate) : dash}</td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {line.discount ? (line.discount.kind === 'percent' ? formatPercent(line.discount.value) : formatMoney(line.discountAmount)) : dash}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatMoney(line.taxableAmount)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatPercent(line.taxRate.appliedRate)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatMoney(tax)}</td>
                  <td className="px-3 py-2">
                    <ItcChip value={line.itcEligibility} />
                    <span className="mt-0.5 block text-xs tabular-nums text-text-muted">{formatMoney(line.itcAmount)}</span>
                  </td>
                  <td className="px-3 py-2">{line.reverseCharge ? <RcmBadge /> : dash}</td>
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
          <SectionCard title={t('purchase:summary.notes')}>
            <p className="whitespace-pre-line text-sm text-text-muted">{doc.notes}</p>
          </SectionCard>
        ) : (
          <div aria-hidden="true" className="hidden lg:block" />
        )}
        <PurchaseTotalsPanel totals={doc.totals} regime={doc.taxRegime} stateHalfLabel={doc.stateHalfLabel} breakup={doc.breakup} />
      </div>
    </div>
  );
}

/** The documents this bill came from or led to, and (for holders of `accounting.view`) the voucher it posted. */
function Links({ doc }: { doc: PurchaseDocumentDetail }) {
  const { t } = usePurchaseTranslation();
  const hasLinks = doc.links.targets.length > 0 || doc.links.sources.length > 0 || doc.voucher;
  if (!hasLinks) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-1 border-t border-border pt-3 text-sm">
      {doc.links.sources.map((source) => (
        <span key={source.id} className="text-text-muted">
          {t(`purchase:bill.links.source.${source.docType}`)}{' '}
          {source.docType === 'purchase_order' ? (
            <Link to={orderPath(source.id)} className={LINK_CLASS}>
              {source.number ?? t('purchase:list.draft')}
            </Link>
          ) : (
            <span className="font-medium text-text">{source.number ?? t('purchase:list.draft')}</span>
          )}
        </span>
      ))}
      {doc.links.targets.map((target) => (
        <span key={target.id} className="text-text-muted">
          {t(`purchase:bill.links.target.${target.docType}`)}{' '}
          {target.docType === 'debit_note' ? (
            <Link to={debitNotePath(target.id)} className={LINK_CLASS}>
              {target.number ?? t('purchase:list.draft')}
            </Link>
          ) : (
            <span className="font-medium text-text">{target.number ?? t('purchase:list.draft')}</span>
          )}
        </span>
      ))}
      {doc.voucher ? (
        <Can permission="accounting.view">
          <span className="text-text-muted">
            {t('purchase:bill.links.voucher')}{' '}
            <Link to={`/accounting/vouchers/${doc.voucher.id}`} className={LINK_CLASS}>
              {doc.voucher.number}
            </Link>
          </span>
        </Can>
      ) : null}
    </div>
  );
}
