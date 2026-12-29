import type { ReviewStatusView, SalesDocumentDetail, SalesIssue } from '@books/shared';
import { ArrowLeft, Pencil } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';

import { SalesInvoiceReviewPanel } from './SalesInvoiceReviewPanel.js';
import { SettlementStatusChip, useSettlements } from '../../entities/banking-document/index.js';
import { isReviewConflict, postedChangeBlocked, useFetchReviewStatus, useReviewStatus, useReviewerName } from '../../entities/review-item/index.js';
import {
  DocumentNumber,
  DocumentSummaryCard,
  INVOICES_PATH,
  EinvoiceLink,
  EwayBillLink,
  PackingListLink,
  SalesIssuesBanner,
  SALES_SEGMENT_TYPES,
  SalesStatusChip,
  creditNotePath,
  invoicePath,
  salesDocumentPath,
  salesSuggestion,
  useInvoice,
} from '../../entities/sales-document/index.js';
import { CopyInvoiceAction } from '../../features/copy-sales-invoice/index.js';
import { CreateCreditNoteAction } from '../../features/create-credit-note/index.js';
import { DiscardSalesDocumentAction } from '../../features/discard-sales-document/index.js';
import { PostSalesDocumentAction } from '../../features/post-sales-document/index.js';
import { PrintSalesDocument } from '../../features/print-sales-document/index.js';
import { RecordDocumentPaymentAction } from '../../features/record-document-payment/index.js';
import { RecordInvoiceReceiptAction } from '../../features/record-invoice-receipt/index.js';
import { SetInvoiceAgentAction } from '../../features/set-invoice-agent/index.js';
import { ShareSalesDocument } from '../../features/share-sales-document/index.js';
import { useSubmitForReview } from '../../features/submit-for-review/index.js';
import { VoidSalesDocumentAction } from '../../features/void-sales-document/index.js';
import { ApiError } from '../../shared/api/client.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { stateName, translateApiError, useSalesTranslation } from '../../shared/i18n/index.js';
import { formatDate, formatDateTime } from '../../shared/lib/dates.js';
import { formatMoney, formatPercent, formatQuantity, formatRate, isPositiveMoney, sumMoney } from '../../shared/lib/money.js';
import { usePageCrumb } from '../../shared/lib/page-crumb.js';
import { statusTone } from '../../shared/lib/status-tone.js';
import {
  Alert,
  ApiErrorState,
  Button,
  Can,
  DescriptionList,
FreeGoods,
  FadeIn,
  LotList,
  MoreActions,
  PageContainer,
  PageHeader,
  PageSkeleton,
  SectionCard,
  StatusChip,
  toast,
} from '../../shared/ui/index.js';
import { useAiFill } from '../../widgets/ai-bill-fill/index.js';
import { DocumentPaymentsPanel } from '../../widgets/document-payments-panel/index.js';
import { RecordHistoryButton } from '../../widgets/record-history/index.js';
import { ReviewActions } from '../../widgets/review-panel/index.js';
import { SalesDocumentEntry, SalesTotalsPanel } from '../../widgets/sales-document-entry/index.js';
import type { SalesEntryExtra, SalesEntryOutcome } from '../../widgets/sales-document-entry/index.js';

const LINK_CLASS = 'font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const BACK_CLASS =
  'inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const DOCUMENT_TYPE = 'sales_invoice';

interface ArrivalState {
  warnings?: SalesIssue[] | undefined;
  outcome?: SalesEntryOutcome | undefined;
  changedId?: string | undefined;
  reviewer?: string | undefined;
  number?: string | null | undefined;
  submitError?: string | undefined;
}

/**
 * `/sales/invoices/new` and `/sales/invoices/:id` (T-1311 D1): the entry form for a new invoice, or the invoice with its
 * actions per permission and review state. A draft or returned invoice is edited in place.
 */
export function SalesInvoicePage() {
  const { id } = useParams();
  return id ? <ViewInvoice id={id} /> : <NewInvoice />;
}

function useArrivalNavigate() {
  const navigate = useNavigate();
  return (doc: SalesDocumentDetail, outcome: SalesEntryOutcome, extra?: SalesEntryExtra) => {
    void navigate(invoicePath(doc.id), { state: { outcome, changedId: doc.id, ...extra } satisfies ArrivalState });
  };
}

function NewInvoice() {
  const { t } = useSalesTranslation();
  const navigate = useNavigate();
  const done = useArrivalNavigate();
  const fill = useAiFill('sale', salesSuggestion);
  return (
    <PageContainer>
      <Link to={INVOICES_PATH} className={`${BACK_CLASS} max-md:hidden`}>
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        {t('sales:invoice.back')}
      </Link>
      <PageHeader title={t('sales:entry.title.new')} description={t('sales:entry.description.new')} />
      {fill.panel}
      <SalesDocumentEntry
        key={fill.key}
        mode="create"
        suggestion={fill.suggestion}
        onDone={(...saved) => {
          fill.accept();
          done(...saved);
        }}
        onCancel={() => void navigate(INVOICES_PATH)}
      />
    </PageContainer>
  );
}

function ViewInvoice({ id }: { id: string }) {
  const { t } = useSalesTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [search, setSearch] = useSearchParams();
  const arrival = (location.state as ArrivalState | null) ?? {};
  const [submittedTo, setSubmittedTo] = useState<string | null>(null);
  const query = useInvoice(id);
  const doc = query.data;
  usePageCrumb(doc?.number);

  const statusQuery = useReviewStatus(DOCUMENT_TYPE, id, doc !== undefined);
  // A 404 means the document is not reviewable after all: fall back to the plain actions.
  const notReviewable = statusQuery.error instanceof ApiError && statusQuery.error.status === 404;
  const status = statusQuery.data;
  const reviewItem = status?.item ? (status as ReviewStatusView & { item: NonNullable<ReviewStatusView['item']> }) : null;
  const editing = search.get('edit') === '1';
  const setEditing = (on: boolean) => setSearch(on ? { edit: '1' } : {}, { replace: true });

  if (query.error) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('sales:invoice.what')} />;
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
  // A draft that already has a review item is posted or submitted through the review actions only (T-1311 D6).
  const directActionsAllowed = status === undefined || (!status.item && status.capabilities.directPostAllowed);

  if (editing && editAllowed) {
    const stopEditing = () => setEditing(false);
    return (
      <PageContainer>
        <button type="button" onClick={stopEditing} className={BACK_CLASS}>
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          {t('sales:invoice.backToDocument')}
        </button>
        <PageHeader title={t('sales:entry.title.edit')} description={t('sales:entry.description.edit')} />
        <SalesDocumentEntry
          mode="edit"
          directActionsAllowed={directActionsAllowed}
          doc={doc}
          onDone={(_saved, outcome, extra) => {
            stopEditing();
            reload();
            toast({ tone: 'success', title: t('sales:toast.saved') });
            void navigate(invoicePath(id), { replace: true, state: { outcome, changedId: id, ...extra } satisfies ArrivalState });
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
      <Link to={INVOICES_PATH} state={{ changedId: arrival.changedId ?? id }} className={`${BACK_CLASS} max-md:hidden`}>
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        {t('sales:invoice.back')}
      </Link>

      <PageHeader
        title={`${t('sales:invoice.type')} · ${doc.number ?? t('sales:list.draft')}`}
        description={`${doc.customer.name} · ${formatDate(doc.date)}`}
        meta={<SalesStatusChip status={doc.status} review={doc.review} size="md" />}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <RecordHistoryButton entityType="sales_document" entityId={doc.id} hasReviewPanel={Boolean(reviewItem)} />
            <EinvoiceLink doc={doc} />
            <EwayBillLink doc={doc} />
            <PackingListLink doc={doc} />
            <PrintSalesDocument type="sales_invoice" doc={doc} />
            <ShareSalesDocument doc={doc} />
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

      <InvoiceSummary doc={doc} />

      {arrival.outcome === 'posted' && doc.status === 'posted' && doc.number ? <Alert tone="success" title={t('sales:invoice.postedAs', { number: doc.number })} /> : null}
      {arrival.outcome === 'draft' ? <Alert tone="success" title={t('sales:invoice.draftSaved')} /> : null}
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
      {arrival.outcome === 'posted' && doc.status === 'posted' && arrival.warnings && arrival.warnings.length > 0 ? <SalesIssuesBanner warnings={arrival.warnings} names={names} /> : null}
      {doc.status === 'draft' || doc.status === 'issued' ? <SalesIssuesBanner blocking={doc.issues.blocking} warnings={doc.issues.warnings} names={names} /> : null}
      {doc.status === 'voided' ? (
        <Alert tone="warning" title={t('sales:invoice.cancelled.title')} description={t('sales:invoice.cancelled.body', { reason: doc.voidReason ?? '' })} />
      ) : null}
      {doc.status === 'discarded' ? <Alert tone="info" title={t('sales:invoice.discarded')} /> : null}

      <div className={reviewItem || doc.status === 'posted' ? 'grid gap-6 xl:grid-cols-[minmax(0,1fr)_24rem] xl:items-start' : 'flex flex-col gap-6'}>
        <div className="min-w-0">
          <Details doc={doc} />
        </div>
        {reviewItem || doc.status === 'posted' ? (
          <div className="flex min-w-0 flex-col gap-4">
            {doc.status === 'posted' ? <DocumentPaymentsPanel targetType="sales_invoice" targetId={doc.id} party={{ id: doc.customer.id, name: doc.customer.name }} /> : null}
            {reviewItem ? <SalesInvoiceReviewPanel status={reviewItem} /> : null}
          </div>
        ) : null}
      </div>
    </PageContainer>
    </FadeIn>
  );
}

/** The header card: customer and GSTIN, dates, the amount and, once posted, what is still due. */
function InvoiceSummary({ doc }: { doc: SalesDocumentDetail }) {
  const { t } = useSalesTranslation();
  const canView = usePermission('sales.view');
  const view = useSettlements('sales_invoice', [doc.id], doc.status === 'posted' && canView).data?.get(doc.id);
  const snap = doc.customerSnapshot;
  return (
    <DocumentSummaryCard
      party={{ name: snap.name, gstin: snap.gstin }}
      facts={[
        { label: t('sales:invoice.field.number'), value: <DocumentNumber number={doc.number} /> },
        { label: t('sales:invoice.field.date'), value: <span className="tabular-nums">{formatDate(doc.date)}</span> },
        { label: t('sales:invoice.field.dueDate'), value: doc.dueDate ? <span className="tabular-nums">{formatDate(doc.dueDate)}</span> : '—' },
      ]}
      amount={formatMoney(doc.totals.grandTotal)}
      settlement={
        view ? (
          <>
            <SettlementStatusChip status={view.status} />
            {isPositiveMoney(view.balance) ? (
              <span className="text-sm tabular-nums text-text-muted">
                {t('sales:summary.balanceDue')} <span className="font-medium text-text">{formatMoney(view.balance)}</span>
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
  // Under practice review the accounting firm controls a posted document: cancel is not offered (T-1005 / Q-REV-19 A).
  const practiceControlled = status !== null && postedChangeBlocked(status);

  /** Review turned out to be on: submit this draft instead of posting it. */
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
      toast({ tone: 'danger', title: isReviewConflict(error) ? t('sales:toast.stale') : translateApiError(error) });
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
        {doc.status !== 'discarded' ? <CopyInvoiceAction id={doc.id} onCopied={(copy) => onNavigate(invoicePath(copy.id), { outcome: 'draft', changedId: copy.id })} /> : null}
        <SetInvoiceAgentAction doc={doc} onChanged={onChanged} />
        {posted ? <CreateCreditNoteAction invoice={doc} onCreated={(result) => onNavigate(`${creditNotePath(result.document.id)}?edit=1`)} /> : null}
        {/* Only an unnumbered draft with no review item can be discarded here; a numbered one is abandoned through review. */}
        {discardable ? (
          <div className="contents" data-tone="danger">
            <DiscardSalesDocumentAction doc={doc} onDiscarded={() => onNavigate(`${INVOICES_PATH}?status=draft`)} onStale={onChanged} />
          </div>
        ) : null}
        {posted && !practiceControlled ? (
          <div className="contents" data-tone="danger">
            <VoidSalesDocumentAction doc={doc} onVoided={onChanged} onStale={onChanged} />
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
          onDiscarded={() => onNavigate(`${INVOICES_PATH}?status=draft`)}
        />
      ) : null}
      {draft && (legacy || (!status.item && status.capabilities.directPostAllowed)) && doc.lines.length > 0 ? (
        <PostSalesDocumentAction doc={doc} onPosted={onChanged} onStale={onChanged} onSubmitInstead={legacy ? undefined : submitInstead} />
      ) : null}
      {posted ? <RecordDocumentPaymentAction targetType="sales_invoice" targetId={doc.id} partyId={doc.customer.id} variant="primary" /> : null}
      {posted ? <RecordInvoiceReceiptAction invoiceId={doc.id} invoiceNumber={doc.number ?? ''} customer={{ id: doc.customer.id, name: doc.customer.name }} variant="primary" /> : null}
    </>
  );
}

const TABLE = 'w-full border-collapse text-sm';

function Details({ doc }: { doc: SalesDocumentDetail }) {
  const { t } = useSalesTranslation();
  const dash = '—';
  const half = doc.stateHalfLabel === 'UTGST' ? t('sales:totals.utgst') : t('sales:totals.sgst');
  const inter = doc.taxRegime === 'inter';
  const snap = doc.customerSnapshot;
  // The ledger's name is accounting detail: shown to holders of `accounting.view` only (as the entry form does).
  const canSeeLedger = usePermission('accounting.view');
  // Credited columns show once a live credit note has taken anything from a line (T-1313 D3).
  const hasCredits = doc.lines.some((l) => isPositiveMoney(l.creditedQuantity ?? '0') || isPositiveMoney(l.creditedTaxable ?? '0'));
  return (
    <div className="flex flex-col gap-6">
      <SectionCard title={t('sales:summary.details')}>
        <DescriptionList
          items={[
            ...(snap.billingAddress ? [{ label: t('sales:invoice.field.customer'), value: <span className="whitespace-pre-line">{snap.billingAddress}</span> }] : []),
            {
              label: t('sales:invoice.field.placeOfSupply'),
              value: (
                <span>
                  {stateName(t, doc.placeOfSupply)} ({doc.placeOfSupply})
                  <span className="ml-2 text-xs text-text-muted">{inter ? t('sales:invoice.regime.inter') : t('sales:invoice.regime.intra')}</span>
                </span>
              ),
            },
            ...(doc.shipTo && (doc.shipTo.name || doc.shipTo.address || doc.shipTo.stateCode)
              ? [
                  {
                    label: t('sales:invoice.field.shipTo'),
                    value: (
                      <span className="flex flex-col">
                        {doc.shipTo.name ? <span>{doc.shipTo.name}</span> : null}
                        {doc.shipTo.address ? <span className="whitespace-pre-line text-xs text-text-muted">{doc.shipTo.address}</span> : null}
                        {doc.shipTo.stateCode ? <span className="text-xs text-text-muted">{stateName(t, doc.shipTo.stateCode)}</span> : null}
                      </span>
                    ),
                  },
                ]
              : []),
            { label: t('sales:invoice.field.pricesIncludeTax'), value: doc.pricesIncludeTax ? t('sales:invoice.yes') : t('sales:invoice.no') },
            ...(doc.customerReference
              ? [{ label: t('sales:invoice.field.customerReference'), value: `${doc.customerReference}${doc.customerReferenceDate ? ` · ${formatDate(doc.customerReferenceDate)}` : ''}` }]
              : []),
            ...(doc.salesLedger && canSeeLedger ? [{ label: t('sales:invoice.field.salesLedger'), value: doc.salesLedger.name }] : []),
            ...(doc.godown ? [{ label: t('sales:invoice.field.godown'), value: doc.godown.name }] : []),
            ...(doc.agent ? [{ label: t('sales:agent.field'), value: t('sales:agent.withRate', { name: doc.agent.name, percent: doc.agent.commissionPercent }) }] : []),
            { label: t('sales:invoice.field.createdBy'), value: doc.createdBy.name },
            { label: t('sales:invoice.field.issuedAt'), value: doc.issuedAt ? <span className="tabular-nums">{formatDateTime(doc.issuedAt)}</span> : dash },
          ]}
        />
        <Links doc={doc} />
      </SectionCard>

      <SectionCard title={t('sales:summary.items')} className="overflow-hidden" bodyClassName="p-0">
        <div className="overflow-x-auto">
        <table className={`${TABLE} ${hasCredits ? 'min-w-[68rem]' : 'min-w-[56rem]'}`}>
          <caption className="sr-only">{t('sales:invoice.lines.caption')}</caption>
          <thead className="bg-header text-xs font-semibold text-header-foreground">
            <tr>
              <th scope="col" className="w-10 px-3 py-2 text-center font-medium">
                {t('sales:entry.grid.number')}
              </th>
              <th scope="col" className="px-3 py-2 text-left font-medium">
                {t('sales:entry.grid.item')}
              </th>
              <th scope="col" className="px-3 py-2 text-left font-medium">
                {t('sales:entry.grid.hsn')}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {t('sales:entry.grid.quantity')}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {t('sales:entry.grid.rate')}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {t('sales:entry.grid.discount')}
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
              {hasCredits ? (
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  {t('sales:creditNote.invoice.credited')}
                </th>
              ) : null}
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
                    {line.godown ? <span className="block text-xs text-text-subtle">{line.godown.name}</span> : null}
                    {line.source ? (
                      <span className="block text-xs text-text-muted" data-testid="line-source">
                        {line.source.docType in SALES_SEGMENT_TYPES ? (
                          <Link to={salesDocumentPath(line.source.docType as keyof typeof SALES_SEGMENT_TYPES, line.source.documentId)} className={LINK_CLASS}>
                            {t('sales:entry.grid.fromSource', { number: line.source.number ?? t('sales:list.draft') })}
                          </Link>
                        ) : (
                          t('sales:entry.grid.fromSource', { number: line.source.number ?? '' })
                        )}
                      </span>
                    ) : null}
                    <LotList lots={line.lots} />
                  </td>
                  <td className="px-3 py-2 tabular-nums">{line.hsnCode ?? dash}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{line.quantity ? `${formatQuantity(line.quantity)} ${line.item.unit}` : dash}<FreeGoods line={line} /></td>
                  <td className="px-3 py-2 text-right tabular-nums">{line.rate ? formatRate(line.rate) : dash}</td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {line.discount ? (line.discount.kind === 'percent' ? formatPercent(line.discount.value) : formatMoney(line.discountAmount)) : dash}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatMoney(line.taxableAmount)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatPercent(line.taxRate.rate)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatMoney(tax)}</td>
                  <td className="px-3 py-2 text-right font-medium tabular-nums">{formatMoney(line.lineTotal)}</td>
                  {hasCredits ? (
                    <td className="px-3 py-2 text-right tabular-nums" data-testid={`credited-${line.lineNo}`}>
                      {isPositiveMoney(line.creditedQuantity ?? '0') ? <span className="block">{`${formatQuantity(line.creditedQuantity ?? '0')} ${line.item.unit}`}</span> : null}
                      {isPositiveMoney(line.creditedTaxable ?? '0') ? <span className="block text-xs text-text-muted">{formatMoney(line.creditedTaxable ?? '0')}</span> : dash}
                    </td>
                  ) : null}
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
      </SectionCard>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        {doc.notes || doc.terms ? (
          <SectionCard title={t('sales:summary.notesTerms')}>
            <div className="flex flex-col gap-3 text-sm">
              {doc.notes ? (
                <div>
                  <p className="font-medium text-text">{t('sales:entry.notes')}</p>
                  <p className="whitespace-pre-line text-text-muted">{doc.notes}</p>
                </div>
              ) : null}
              {doc.terms ? (
                <div>
                  <p className="font-medium text-text">{t('sales:entry.terms')}</p>
                  <p className="whitespace-pre-line text-text-muted">{doc.terms}</p>
                </div>
              ) : null}
            </div>
          </SectionCard>
        ) : (
          <div aria-hidden="true" className="hidden lg:block" />
        )}
        <SalesTotalsPanel totals={doc.totals} regime={doc.taxRegime} stateHalfLabel={doc.stateHalfLabel} breakup={doc.breakup} tcs={doc.tcs} />
      </div>
    </div>
  );
}

/** Copied-from, the documents made from this one, and (for holders of `accounting.view`) the voucher it posted. */
function Links({ doc }: { doc: SalesDocumentDetail }) {
  const { t } = useSalesTranslation();
  const hasLinks = doc.copiedFrom || doc.links.targets.length > 0 || doc.links.sources.length > 0 || doc.voucher;
  if (!hasLinks) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-1 border-t border-border pt-3 text-sm">
      {doc.copiedFrom ? (
        <span className="text-text-muted">
          {t('sales:invoice.links.copiedFrom')}{' '}
          <Link to={invoicePath(doc.copiedFrom.id)} className={LINK_CLASS}>
            {doc.copiedFrom.number ?? t('sales:list.draft')}
          </Link>
        </span>
      ) : null}
      {doc.links.targets.map((target) => (
        <span key={target.id} className="inline-flex items-center gap-1 text-text-muted">
          {t(`sales:invoice.links.target.${target.docType}`)}{' '}
          {target.docType === 'credit_note' ? (
            <Link to={creditNotePath(target.id)} className={LINK_CLASS}>
              {target.number ?? t('sales:list.draft')}
            </Link>
          ) : (
            <span className="font-medium text-text">{target.number ?? t('sales:list.draft')}</span>
          )}
          <StatusChip tone={statusTone('sales', target.status)}>{t(`sales:invoice.links.status.${target.status}`)}</StatusChip>
        </span>
      ))}
      {doc.voucher ? (
        <Can permission="accounting.view">
          <span className="text-text-muted">
            {t('sales:invoice.links.voucher')}{' '}
            <Link to={`/accounting/vouchers/${doc.voucher.id}`} className={LINK_CLASS}>
              {doc.voucher.number}
            </Link>
          </span>
        </Can>
      ) : null}
    </div>
  );
}
