import type { ExpenseDetail, ExpenseIssue, ExpenseReceiptView, ReviewStatusView } from '@books/shared';
import { ArrowLeft, Pencil, Receipt } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';

import { ExpenseReviewPanel } from './ExpenseReviewPanel.js';
import {
  EXPENSE_LIST_PATH,
  ExpenseIssuesBanner,
  ExpenseNumber,
  ExpenseStatusChip,
  ExpenseSummaryCard,
  ExpenseTotalsPanel,
  ItcChip,
  PaymentModeChip,
  RcmBadge,
  expensePath,
  recurringExpensePath,
  useExpense,
} from '../../entities/expense/index.js';
import { useReceipt } from '../../entities/expense-receipt/index.js';
import { isReviewConflict, postedChangeBlocked, useFetchReviewStatus, useReviewStatus, useReviewerName } from '../../entities/review-item/index.js';
import { DiscardExpenseAction } from '../../features/discard-expense/index.js';
import { PostExpenseAction } from '../../features/post-expense/index.js';
import { RecordDocumentPaymentAction } from '../../features/record-document-payment/index.js';
import { useSubmitForReview } from '../../features/submit-for-review/index.js';
import { VoidExpenseAction } from '../../features/void-expense/index.js';
import { ApiError } from '../../shared/api/client.js';
import { enumLabel, stateName, translateApiError, useExpensesTranslation } from '../../shared/i18n/index.js';
import { formatDate, formatDateTime } from '../../shared/lib/dates.js';
import { formatMoney, formatPercent, sumMoney } from '../../shared/lib/money.js';
import { usePageCrumb } from '../../shared/lib/page-crumb.js';
import { Alert, ApiErrorState, Button, Can, Card, DescriptionList, FadeIn, PageHeader, Skeleton, toast, useMediaQuery } from '../../shared/ui/index.js';
import { DocumentPaymentsPanel } from '../../widgets/document-payments-panel/index.js';
import { ExpenseEntry } from '../../widgets/expense-entry/index.js';
import type { ExpenseEntryOutcome } from '../../widgets/expense-entry/index.js';
import { ExpenseReceiptPanel } from '../../widgets/expense-receipt-panel/index.js';
import type { PanelReceipt } from '../../widgets/expense-receipt-panel/index.js';
import { RecordHistoryButton } from '../../widgets/record-history/index.js';
import { ReviewActions } from '../../widgets/review-panel/index.js';

const LINK_CLASS = 'font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const BACK_CLASS = 'inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const DOCUMENT_TYPE = 'expense';

interface ArrivalState {
  warnings?: ExpenseIssue[] | undefined;
  outcome?: ExpenseEntryOutcome | undefined;
  changedId?: string | undefined;
  reviewer?: string | undefined;
  number?: string | null | undefined;
  submitError?: string | undefined;
}

/**
 * `/expenses/new` and `/expenses/:id` (T-1511 D1): the entry form for a new expense, or the expense with its actions per
 * permission and review state. A draft or returned expense is edited in place.
 */
export function ExpensePage() {
  const { id } = useParams();
  return id ? <ViewExpense id={id} /> : <NewExpense />;
}

const toPanelReceipt = (r: ExpenseReceiptView): PanelReceipt => ({ id: r.id, fileName: r.fileName, contentType: r.contentType, status: r.status, uploadedBy: r.uploadedBy, createdAt: r.createdAt });

function NewExpense() {
  const { t } = useExpensesTranslation();
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const seedId = search.get('receipt');
  // Receipts the form holds (uploaded here, or opened from the Receipts tab); sent as `receiptIds` on the first save.
  const [receipts, setReceipts] = useState<PanelReceipt[]>([]);
  const [extracted, setExtracted] = useState<ExpenseReceiptView | null>(null);
  const seed = useReceipt(seedId, { poll: false });
  const seedData = seed.data;
  useEffect(() => {
    if (seedData) setReceipts((prev) => (prev.some((r) => r.id === seedData.id) ? prev : [toPanelReceipt(seedData), ...prev]));
  }, [seedData]);
  const add = (r: ExpenseReceiptView) => setReceipts((prev) => (prev.some((p) => p.id === r.id) ? prev : [...prev, toPanelReceipt(r)]));
  return (
    <div className="flex flex-col gap-4">
      <Link to={EXPENSE_LIST_PATH} className={`${BACK_CLASS} max-md:hidden`}>
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        {t('expenses:view.back')}
      </Link>
      <PageHeader title={t('expenses:entry.title.new')} description={t('expenses:entry.description.new')} />
      {seedId && seed.error ? <Alert tone="warning" title={t('expenses:receipts.openFailed')} /> : null}
      <ExpenseEntry
        mode="create"
        receiptIds={receipts.map((r) => r.id)}
        extractedReceipt={extracted}
        receiptRegion={<ExpenseReceiptPanel receipts={receipts} onUploaded={add} onExtracted={setExtracted} onDetached={(id) => setReceipts((prev) => prev.filter((r) => r.id !== id))} />}
        onDone={(doc, outcome, extra) => void navigate(expensePath(doc.id), { state: { outcome, changedId: doc.id, ...extra } satisfies ArrivalState })}
        onCancel={() => void navigate(EXPENSE_LIST_PATH)}
      />
    </div>
  );
}

function ViewExpense({ id }: { id: string }) {
  const { t } = useExpensesTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [search, setSearch] = useSearchParams();
  const wide = useMediaQuery('(min-width: 1024px)');
  const arrival = (location.state as ArrivalState | null) ?? {};
  const [submittedTo, setSubmittedTo] = useState<string | null>(null);
  const query = useExpense(id);
  const doc = query.data;
  usePageCrumb(doc ? (doc.number ?? t('expenses:list.draft')) : null);

  const statusQuery = useReviewStatus(DOCUMENT_TYPE, id, doc !== undefined);
  // A 404 means the expense is not reviewable after all: fall back to the plain actions.
  const notReviewable = statusQuery.error instanceof ApiError && statusQuery.error.status === 404;
  const status = statusQuery.data;
  const reviewItem = status?.item ? (status as ReviewStatusView & { item: NonNullable<ReviewStatusView['item']> }) : null;
  const editing = search.get('edit') === '1';
  const setEditing = (on: boolean) => setSearch(on ? { edit: '1' } : {}, { replace: true });

  if (query.error) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('expenses:view.what')} />;
  if (!doc) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-10 w-80" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  const reload = () => {
    void query.refetch();
    void statusQuery.refetch();
  };
  const statusReady = notReviewable || status !== undefined;
  // Read-only for the author while the expense is with the reviewer (`editMode` null); the server enforces it too.
  const editAllowed = doc.status === 'draft' && statusReady && (status === undefined || status.capabilities.editMode !== null);
  // A draft that already has a review item is posted or submitted through the review actions only (T-1511 D6).
  const directActionsAllowed = status === undefined || (!status.item && status.capabilities.directPostAllowed);

  if (editing && editAllowed) {
    const stopEditing = () => setEditing(false);
    return (
      <div className="flex flex-col gap-4">
        <button type="button" onClick={stopEditing} className={BACK_CLASS}>
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          {t('expenses:view.backToExpense')}
        </button>
        <PageHeader title={t('expenses:entry.title.edit')} description={t('expenses:entry.description.edit')} />
        <ExpenseEntry
          mode="edit"
          directActionsAllowed={directActionsAllowed}
          doc={doc}
          receiptRegion={<ExpenseReceiptPanel receipts={doc.receipts} expenseId={doc.id} />}
          onDone={(_saved, outcome, extra) => {
            stopEditing();
            reload();
            toast({ tone: 'success', title: t('expenses:toast.saved') });
            void navigate(expensePath(id), { replace: true, state: { outcome, changedId: id, ...extra } satisfies ArrivalState });
          }}
          onCancel={stopEditing}
          onReload={reload}
        />
      </div>
    );
  }

  const shownNumber = arrival.number ?? doc.number;
  // Only a posted expense on credit has anything to settle; a paid one was settled when it was recorded (T-1612 D1).
  const showPayments = doc.status === 'posted' && doc.paymentMode === 'payable';

  return (
    <FadeIn className="flex flex-col gap-4">
      <Link to={EXPENSE_LIST_PATH} state={{ changedId: arrival.changedId ?? id }} className={`${BACK_CLASS} max-md:hidden`}>
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        {t('expenses:view.back')}
      </Link>

      <PageHeader
        icon={Receipt}
        title={`${t('expenses:view.type')} · ${doc.number ?? t('expenses:list.draft')}`}
        description={doc.vendor.name ?? t('expenses:view.noVendor')}
        meta={<ExpenseStatusChip status={doc.status} review={doc.review} size="md" />}
        actions={
          <div className="flex flex-wrap gap-2">
            <RecordHistoryButton entityType="expense" entityId={doc.id} hasReviewPanel={Boolean(reviewItem)} />
            <Actions
              doc={doc}
              status={status ?? null}
              statusReady={statusReady}
              editAllowed={editAllowed}
              onEdit={() => setEditing(true)}
              onChanged={reload}
              onSubmitted={(reviewer) => setSubmittedTo(reviewer)}
              onNavigate={(to) => void navigate(to)}
            />
          </div>
        }
      />

      {arrival.outcome === 'posted' && doc.status === 'posted' && doc.number ? <Alert tone="success" title={t('expenses:view.postedAs', { number: doc.number })} /> : null}
      {arrival.outcome === 'draft' ? <Alert tone="success" title={t('expenses:view.draftSaved')} /> : null}
      {arrival.outcome === 'edited' ? <Alert tone="success" title={t('expenses:view.edited')} /> : null}
      <ReviewNotices
        submittedTo={reviewItem?.item.state === 'submitted' ? (submittedTo ?? (arrival.outcome === 'submitted' ? (arrival.reviewer ?? '') : null)) : null}
        number={shownNumber}
        submitError={arrival.submitError}
        statusFailed={Boolean(statusQuery.error) && !notReviewable}
        onRetry={() => void statusQuery.refetch()}
        needsReview={doc.status === 'draft' && Boolean(status) && !status?.item && Boolean(status?.capabilities.canSubmit) && !status?.capabilities.directPostAllowed}
        withReviewer={Boolean(reviewItem) && reviewItem?.item.state === 'submitted' && !status?.capabilities.canWithdraw}
      />
      {arrival.outcome === 'posted' && doc.status === 'posted' && arrival.warnings && arrival.warnings.length > 0 ? <ExpenseIssuesBanner warnings={arrival.warnings} /> : null}
      {doc.status === 'draft' ? <ExpenseIssuesBanner blocking={doc.issues.blocking} warnings={doc.issues.warnings} /> : null}
      {doc.status === 'voided' ? <Alert tone="warning" title={t('expenses:view.cancelled.title')} description={t('expenses:view.cancelled.body', { reason: doc.voidReason ?? '' })} /> : null}
      {doc.status === 'discarded' ? <Alert tone="info" title={t('expenses:view.discarded')} /> : null}

      <ExpenseSummaryCard
        party={{ name: doc.vendor.name ?? t('expenses:view.noVendor'), detail: doc.vendor.gstin ? t('expenses:view.gstin', { gstin: doc.vendor.gstin }) : t('expenses:vendor.unregistered') }}
        facts={[
          { label: t('expenses:view.field.number'), value: <ExpenseNumber number={shownNumber} underReview={doc.review?.state === 'submitted' || doc.review?.state === 'returned'} /> },
          { label: t('expenses:view.field.date'), value: <span className="tabular-nums">{formatDate(doc.date)}</span> },
          {
            label: t('expenses:view.field.payment'),
            value: (
              <span className="flex flex-wrap items-center gap-2">
                <PaymentModeChip value={doc.paymentMode} />
                {doc.paymentMode === 'payable' ? null : <span>{doc.paidFrom?.name ?? '—'}</span>}
              </span>
            ),
          },
          { label: t('expenses:view.field.vendorBillNumber'), value: doc.vendorBillNumber ?? '—' },
          { label: t('expenses:view.field.vendorBillDate'), value: doc.vendorBillDate ? <span className="tabular-nums">{formatDate(doc.vendorBillDate)}</span> : '—' },
          ...(doc.paymentMode === 'payable' ? [{ label: t('expenses:view.field.dueDate'), value: doc.dueDate ? <span className="tabular-nums">{formatDate(doc.dueDate)}</span> : '—' }] : []),
        ]}
        amount={formatMoney(doc.totals.grandTotal)}
        amountLabel={doc.paymentMode === 'payable' ? t('expenses:totals.amountPayable') : t('expenses:totals.totalPaid')}
        meta={doc.lines.some((l) => l.reverseCharge) ? <RcmBadge /> : undefined}
      />

      <div className={wide && (reviewItem || doc.receipts.length > 0 || showPayments) ? 'grid grid-cols-[minmax(0,1fr)_24rem] items-start gap-4' : 'flex flex-col gap-4'}>
        <div className="min-w-0">
          <Details doc={doc} />
        </div>
        {reviewItem || doc.receipts.length > 0 || showPayments ? (
          <div className="flex min-w-0 flex-col gap-4">
            {showPayments ? <DocumentPaymentsPanel targetType="expense" targetId={doc.id} {...(doc.party ? { party: { id: doc.party.id, name: doc.party.name } } : {})} /> : null}
            {/* A draft the user may edit can still add, unlink or remove receipts; anything else shows them read-only (AC 6). */}
            <ExpenseReceiptPanel receipts={doc.receipts} expenseId={doc.id} readOnly={!(doc.status === 'draft' && editAllowed)} />
            {reviewItem ? <ExpenseReviewPanel status={reviewItem} /> : null}
          </div>
        ) : null}
      </div>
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

/** The review-related banners of the expense page, in the review namespace's words (shared with the other document pages). */
function ReviewNotices({ submittedTo, number, submitError, statusFailed, onRetry, needsReview, withReviewer }: ReviewNoticesProps) {
  const { t } = useExpensesTranslation();
  return (
    <>
      {submittedTo !== null ? <Alert tone="success" title={number ? t('expenses:view.submittedAs', { number, reviewer: submittedTo }) : t('review:page.submitted', { reviewer: submittedTo })} /> : null}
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
  doc: ExpenseDetail;
  status: ReviewStatusView | null;
  statusReady: boolean;
  editAllowed: boolean;
  onEdit: () => void;
  onChanged: () => void;
  onSubmitted: (reviewer: string) => void;
  onNavigate: (to: string) => void;
}

function Actions({ doc, status, statusReady, editAllowed, onEdit, onChanged, onSubmitted, onNavigate }: ActionsProps) {
  const { t } = useExpensesTranslation();
  const submitMutation = useSubmitForReview();
  const fetchStatus = useFetchReviewStatus();
  const reviewerName = useReviewerName();
  const draft = doc.status === 'draft';
  const posted = doc.status === 'posted';
  const legacy = status === null;
  // Under practice review the accounting firm controls a posted expense: cancel is not offered (T-1005 / Q-REV-19 A).
  const practiceControlled = status !== null && postedChangeBlocked(status);

  /** Review turned out to be on: submit this draft instead of posting it. */
  async function submitInstead() {
    const current = await fetchStatus(DOCUMENT_TYPE, doc.id);
    try {
      const response = await submitMutation.mutateAsync({ documentType: DOCUMENT_TYPE, documentId: doc.id, documentVersion: doc.version });
      const who = reviewerName.ofStatus(current);
      const number = response.item.documentNumber;
      toast({ tone: 'success', title: number ? t('expenses:toast.submittedNumbered', { number, reviewer: who }) : t('expenses:toast.submitted', { reviewer: who }) });
      onSubmitted(who);
      onChanged();
    } catch (error) {
      toast({ tone: 'danger', title: isReviewConflict(error) ? t('expenses:toast.stale') : translateApiError(error) });
      onChanged();
      throw error;
    }
  }

  if (!statusReady) return null;
  return (
    <>
      {draft ? (
        <>
          {editAllowed ? (
            <Can permission="expenses.edit">
              <Button type="button" variant="outline" onClick={onEdit}>
                <Pencil aria-hidden="true" className="h-4 w-4" />
                {t('expenses:actions.edit')}
              </Button>
            </Can>
          ) : null}
          {/* Only an unnumbered draft with no review item can be discarded here; a numbered one is abandoned through review. */}
          {doc.number === null && (legacy || !status.item) ? <DiscardExpenseAction expense={doc} onDiscarded={() => onNavigate(`${EXPENSE_LIST_PATH}?status=draft`)} onStale={onChanged} /> : null}
          {!legacy ? (
            <ReviewActions
              status={status}
              documentType={DOCUMENT_TYPE}
              documentId={doc.id}
              documentVersion={doc.version}
              onChanged={onChanged}
              onSubmitted={onSubmitted}
              onDiscarded={() => onNavigate(`${EXPENSE_LIST_PATH}?status=draft`)}
            />
          ) : null}
          {(legacy || (!status.item && status.capabilities.directPostAllowed)) && doc.lines.length > 0 ? (
            <PostExpenseAction expense={doc} onPosted={onChanged} onStale={onChanged} onSubmitInstead={legacy ? undefined : submitInstead} />
          ) : null}
        </>
      ) : null}
      {posted && doc.paymentMode === 'payable' ? <RecordDocumentPaymentAction targetType="expense" targetId={doc.id} partyId={doc.party?.id} /> : null}
      {posted && !practiceControlled ? <VoidExpenseAction expense={doc} onVoided={onChanged} onStale={onChanged} /> : null}
    </>
  );
}

const TABLE = 'w-full border-collapse text-sm';

function Details({ doc }: { doc: ExpenseDetail }) {
  const { t } = useExpensesTranslation();
  const dash = '—';
  const half = doc.stateHalfLabel === 'UTGST' ? t('expenses:totals.utgst') : t('expenses:totals.sgst');
  const inter = doc.taxRegime === 'inter';
  return (
    <div className="flex flex-col gap-4">
      <Card className="p-5 shadow-card">
        <h2 className="mb-3 text-md font-semibold text-text">{t('expenses:view.detailsTitle')}</h2>
        <DescriptionList
          items={[
            {
              label: t('expenses:view.field.placeOfSupply'),
              value: (
                <span>
                  {stateName(t, doc.placeOfSupply)} ({doc.placeOfSupply})
                  <span className="ml-2 text-xs text-text-muted">{inter ? t('expenses:view.regime.inter') : t('expenses:view.regime.intra')}</span>
                </span>
              ),
            },
            { label: t('expenses:view.field.pricesIncludeTax'), value: doc.pricesIncludeTax ? t('expenses:view.yes') : t('expenses:view.no') },
            ...(doc.reference ? [{ label: t('expenses:view.field.reference'), value: doc.reference }] : []),
            { label: t('expenses:view.field.createdBy'), value: doc.createdBy.name },
            { label: t('expenses:view.field.postedAt'), value: doc.postedAt ? <span className="tabular-nums">{formatDateTime(doc.postedAt)}</span> : dash },
          ]}
        />
        <Links doc={doc} />
      </Card>

      <Card className="overflow-x-auto shadow-card">
        <table className={`${TABLE} min-w-[56rem]`}>
          <caption className="sr-only">{t('expenses:view.lines.caption')}</caption>
          <thead className="bg-header text-xs font-semibold text-header-foreground">
            <tr>
              <th scope="col" className="w-10 px-3 py-2 text-center font-medium">
                {t('expenses:entry.grid.number')}
              </th>
              <th scope="col" className="px-3 py-2 text-left font-medium">
                {t('expenses:entry.grid.category')}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {t('expenses:entry.grid.amount')}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {t('expenses:entry.grid.taxable')}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {t('expenses:entry.grid.gst')}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {inter ? t('expenses:totals.igst') : `${t('expenses:totals.cgst')} + ${half}`}
              </th>
              <th scope="col" className="px-3 py-2 text-left font-medium">
                {t('expenses:entry.grid.itc')}
              </th>
              <th scope="col" className="px-3 py-2 text-left font-medium">
                {t('expenses:entry.grid.rcm')}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {t('expenses:entry.grid.total')}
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
                    {line.category.name}
                    {line.description ? <span className="block text-xs text-text-muted">{line.description}</span> : null}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatMoney(line.amount)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatMoney(line.taxableAmount)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{line.taxRate ? formatPercent(line.taxRate.appliedRate) : t('expenses:entry.grid.noGst')}</td>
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
      </Card>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex flex-col gap-3 text-sm">
          {doc.costCentre ? (
            <div>
              <p className="font-medium text-text">{t('expenses:entry.costCentre')}</p>
              <p className="text-text-muted">{doc.costCentre.name}</p>
            </div>
          ) : null}
          {doc.notes ? (
            <div>
              <p className="font-medium text-text">{t('expenses:entry.notes')}</p>
              <p className="whitespace-pre-line text-text-muted">{doc.notes}</p>
            </div>
          ) : null}
        </div>
        <ExpenseTotalsPanel totals={doc.totals} regime={doc.taxRegime} stateHalfLabel={doc.stateHalfLabel} breakup={doc.breakup} paymentMode={doc.paymentMode} />
      </div>
    </div>
  );
}

/** The voucher the expense posted (for holders of `accounting.view`) and the recurring profile it came from (a link to the profile, T-1513 D5). */
function Links({ doc }: { doc: ExpenseDetail }) {
  const { t } = useExpensesTranslation();
  if (!doc.voucher && !doc.recurringProfile) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-1 border-t border-border pt-3 text-sm">
      {doc.voucher ? (
        <Can permission="accounting.view">
          <span className="text-text-muted">
            {enumLabel(t, 'voucherType', doc.voucher.type as never)} {t('expenses:view.links.voucher')}{' '}
            <Link to={`/accounting/vouchers/${doc.voucher.id}`} className={LINK_CLASS}>
              {doc.voucher.number}
            </Link>
          </span>
        </Can>
      ) : null}
      {doc.recurringProfile ? (
        <span className="text-text-muted">
          {t('expenses:view.links.recurring')}{' '}
          <Link to={recurringExpensePath(doc.recurringProfile.id)} className={LINK_CLASS}>
            {doc.recurringProfile.name}
          </Link>
        </span>
      ) : null}
    </div>
  );
}
