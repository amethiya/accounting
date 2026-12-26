import type { PurchaseDocumentDetail, PurchaseIssue, ReviewStatusView } from '@books/shared';
import { ArrowLeft, Pencil } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';

import { PurchaseOrderReviewPanel } from './PurchaseOrderReviewPanel.js';
import {
  DocumentNumber,
  ItcChip,
  ORDERS_PATH,
  PurchaseDerivedChip,
  PurchaseIssuesBanner,
  PurchaseStatusChip,
  PurchaseSummaryCard,
  PurchaseTotalsPanel,
  RcmBadge,
  billPath,
  orderPath,
  usePurchaseDefaults,
  usePurchaseDocument,
} from '../../entities/purchase-document/index.js';
import { isReviewConflict, postedChangeBlocked, useFetchReviewStatus, useReviewStatus, useReviewerName } from '../../entities/review-item/index.js';
import { ClosePurchaseOrderActions } from '../../features/close-purchase-order/index.js';
import { CreateBillFromOrderAction } from '../../features/convert-purchase-order/index.js';
import { DiscardPurchaseDocumentAction } from '../../features/discard-purchase-document/index.js';
import { IssuePurchaseOrderAction } from '../../features/issue-purchase-order/index.js';
import { PrintPurchaseDocument } from '../../features/print-purchase-document/index.js';
import { useSubmitForReview } from '../../features/submit-for-review/index.js';
import { VoidPurchaseDocumentAction } from '../../features/void-purchase-document/index.js';
import { ApiError } from '../../shared/api/client.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { stateName, translateApiError, usePurchaseTranslation } from '../../shared/i18n/index.js';
import { formatDate, formatDateTime } from '../../shared/lib/dates.js';
import { compareMoney, formatMoney, formatPercent, formatQuantity, formatRate, subMoney, sumMoney } from '../../shared/lib/money.js';
import { usePageCrumb } from '../../shared/lib/page-crumb.js';
import { Alert, ApiErrorState, Button, Can, DescriptionList, FreeGoods, FadeIn, MoreActions, PageContainer, PageHeader, PageSkeleton, SectionCard, StatusChip, toast } from '../../shared/ui/index.js';
import { PurchaseAttachmentsPane } from '../../widgets/purchase-attachments/index.js';
import { PurchaseDocumentEntry } from '../../widgets/purchase-document-entry/index.js';
import type { PurchaseEntryOutcome } from '../../widgets/purchase-document-entry/index.js';
import { ReviewActions } from '../../widgets/review-panel/index.js';

const LINK_CLASS = 'font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const BACK_CLASS =
  'inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const DOCUMENT_TYPE = 'purchase_order';
const TABLE = 'w-full border-collapse text-sm';

interface ArrivalState {
  warnings?: PurchaseIssue[] | undefined;
  outcome?: PurchaseEntryOutcome | undefined;
  changedId?: string | undefined;
  reviewer?: string | undefined;
  number?: string | null | undefined;
  submitError?: string | undefined;
}

/**
 * `/purchase/orders/new` and `/purchase/orders/:id` (T-1413 D1, D3, D4): the entry form for a new order, or the order with
 * its actions per permission, review state and fulfilment. A draft or returned order is edited in place; an issued one is
 * not edited (cancel and re-issue). An existing order opens by its link even when the feature is switched off.
 */
export function PurchaseOrderPage() {
  const { id } = useParams();
  return id ? <ViewOrder id={id} /> : <NewOrder />;
}

function NewOrder() {
  const { t } = usePurchaseTranslation();
  const navigate = useNavigate();
  const defaults = usePurchaseDefaults();
  const off = defaults.data?.features.purchaseOrders === false;
  return (
    <PageContainer>
      <Link to={ORDERS_PATH} className={`${BACK_CLASS} max-md:hidden`}>
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        {t('purchase:order.back')}
      </Link>
      <PageHeader title={t('purchase:order.entry.title.new')} description={t('purchase:order.entry.description.new')} />
      {off ? (
        <Alert tone="warning" title={t('purchase:convert.feature')} />
      ) : (
        <>
          <p className="text-sm text-text-muted">{t('purchase:attachments.createHint')}</p>
          <PurchaseDocumentEntry
            mode="create"
            documentType={DOCUMENT_TYPE}
            onDone={(doc, outcome, extra) =>
              void navigate(orderPath(doc.id), {
                state: { outcome, changedId: doc.id, ...extra } satisfies ArrivalState,
              })
            }
            onCancel={() => void navigate(ORDERS_PATH)}
          />
        </>
      )}
    </PageContainer>
  );
}

function ViewOrder({ id }: { id: string }) {
  const { t } = usePurchaseTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [search, setSearch] = useSearchParams();
  const arrival = (location.state as ArrivalState | null) ?? {};
  const [submittedTo, setSubmittedTo] = useState<string | null>(null);
  const query = usePurchaseDocument(DOCUMENT_TYPE, id);
  const doc = query.data;
  usePageCrumb(doc?.number);

  const statusQuery = useReviewStatus(DOCUMENT_TYPE, id, doc !== undefined);
  // A 404 means the document is not reviewable after all: fall back to the plain actions.
  const notReviewable = statusQuery.error instanceof ApiError && statusQuery.error.status === 404;
  const status = statusQuery.data;
  const reviewItem = status?.item ? (status as ReviewStatusView & { item: NonNullable<ReviewStatusView['item']> }) : null;
  const editing = search.get('edit') === '1';
  const setEditing = (on: boolean) => setSearch(on ? { edit: '1' } : {}, { replace: true });

  if (query.error) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('purchase:order.what')} />;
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
  // Read-only for the author while the order is with the reviewer (`editMode` null); the server enforces it too.
  const editAllowed = doc.status === 'draft' && statusReady && (status === undefined || status.capabilities.editMode !== null);
  const directActionsAllowed = status === undefined || (!status.item && status.capabilities.directPostAllowed);

  if (editing && editAllowed) {
    const stopEditing = () => setEditing(false);
    return (
      <PageContainer>
        <button type="button" onClick={stopEditing} className={BACK_CLASS}>
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          {t('purchase:order.backToDocument')}
        </button>
        <PageHeader title={t('purchase:order.entry.title.edit')} description={t('purchase:order.entry.description.edit')} />
        <PurchaseDocumentEntry
          mode="edit"
          documentType={DOCUMENT_TYPE}
          directActionsAllowed={directActionsAllowed}
          doc={doc}
          onDone={(_saved, outcome, extra) => {
            stopEditing();
            reload();
            toast({ tone: 'success', title: t('purchase:order.toast.saved') });
            void navigate(orderPath(id), {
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

  return (
    <FadeIn>
    <PageContainer>
      <Link to={ORDERS_PATH} state={{ changedId: arrival.changedId ?? id }} className={`${BACK_CLASS} max-md:hidden`}>
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        {t('purchase:order.back')}
      </Link>

      <PageHeader
        title={`${t('purchase:order.type')} · ${doc.number ?? t('purchase:list.draft')}`}
        description={`${doc.supplier.name} · ${formatDate(doc.date)}`}
        meta={
          <>
            <PurchaseStatusChip status={doc.status} review={doc.review} size="md" />
            {doc.status === 'issued' ? <PurchaseDerivedChip value={doc.derivedStatus} /> : null}
          </>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <PrintPurchaseDocument type="purchase_order" doc={doc} />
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

      <OrderSummary doc={doc} />

      {arrival.outcome === 'issued' && doc.number ? <Alert tone="success" title={t('purchase:order.banner.issued', { number: doc.number })} /> : null}
      {arrival.outcome === 'draft' && doc.status === 'draft' ? <Alert tone="success" title={t('purchase:order.banner.saved')} /> : null}
      {arrival.outcome === 'edited' && doc.status === 'draft' ? <Alert tone="success" title={t('purchase:order.banner.edited')} /> : null}
      {submittedTo !== null || (arrival.outcome === 'submitted' && reviewItem?.item.state === 'submitted') ? (
        <Alert
          tone="success"
          title={
            shownNumber
              ? t('purchase:bill.submittedAs', {
                  number: shownNumber,
                  reviewer: submittedTo ?? arrival.reviewer ?? '',
                })
              : t('review:page.submitted', { reviewer: submittedTo ?? arrival.reviewer ?? '' })
          }
        />
      ) : null}
      {arrival.submitError ? <Alert tone="warning" title={t('review:page.draftNotSubmitted', { reason: arrival.submitError })} /> : null}
      {statusQuery.error && !notReviewable ? (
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
      {doc.status === 'draft' && status && !status.item && status.capabilities.canSubmit && !status.capabilities.directPostAllowed ? (
        <Alert tone="info" title={t('review:page.needsReview')} />
      ) : null}
      {reviewItem && reviewItem.item.state === 'submitted' && !status?.capabilities.canWithdraw ? <Alert tone="info" title={t('review:page.withReviewer')} /> : null}
      {doc.status === 'draft' || doc.status === 'issued' ? <PurchaseIssuesBanner blocking={doc.issues.blocking} warnings={doc.issues.warnings} names={names} /> : null}
      {doc.status === 'issued' && doc.closedAt ? (
        <Alert
          tone="info"
          title={t('purchase:order.banner.closed.title')}
          description={[t('purchase:order.banner.closed.body'), doc.closeReason ? t('purchase:order.banner.closedReason', { reason: doc.closeReason }) : '']
            .filter(Boolean)
            .join(' ')}
        />
      ) : null}
      {doc.status === 'voided' ? (
        <Alert tone="warning" title={t('purchase:order.banner.cancelled.title')} description={t('purchase:order.banner.cancelled.body', { reason: doc.voidReason ?? '' })} />
      ) : null}
      {doc.status === 'discarded' ? <Alert tone="info" title={t('purchase:bill.discarded')} /> : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_24rem] xl:items-start">
        <div className="min-w-0">
          <Details doc={doc} />
        </div>
        <Can permission="purchase.view">
          <div className="flex min-w-0 flex-col gap-4">
            <PurchaseAttachmentsPane documentId={doc.id} documentStatus={doc.status} collapsible />
            {reviewItem ? <PurchaseOrderReviewPanel status={reviewItem} /> : null}
          </div>
        </Can>
      </div>
    </PageContainer>
    </FadeIn>
  );
}

/** The header card: supplier and GSTIN, order and expected dates, ITC and RCM facts and the order value. */
function OrderSummary({ doc }: { doc: PurchaseDocumentDetail }) {
  const { t } = usePurchaseTranslation();
  const snap = doc.supplierSnapshot;
  const hasRcm = doc.lines.some((l) => l.reverseCharge);
  return (
    <PurchaseSummaryCard
      party={{ name: snap.name, gstin: snap.gstin }}
      facts={[
        { label: t('purchase:bill.field.number'), value: <DocumentNumber number={doc.number} underReview={doc.review?.state === 'submitted' || doc.review?.state === 'returned'} /> },
        { label: t('purchase:order.field.date'), value: <span className="tabular-nums">{formatDate(doc.date)}</span> },
        { label: t('purchase:order.field.expectedDate'), value: doc.expectedDate ? <span className="tabular-nums">{formatDate(doc.expectedDate)}</span> : '—' },
      ]}
      amount={formatMoney(doc.totals.grandTotal)}
      amountLabel={t('purchase:summary.orderValue')}
      meta={
        <>
          <StatusChip tone="success">
            {t('purchase:summary.itc')} {formatMoney(doc.totals.itcTotal)}
          </StatusChip>
          {hasRcm ? <RcmBadge /> : null}
        </>
      }
    />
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
  onNavigate: (to: string) => void;
}

function Actions({ doc, status, statusReady, editAllowed, onEdit, onChanged, onSubmitted, onNavigate }: ActionsProps) {
  const { t } = usePurchaseTranslation();
  const submitMutation = useSubmitForReview();
  const fetchStatus = useFetchReviewStatus();
  const reviewerName = useReviewerName();
  const draft = doc.status === 'draft';
  const issued = doc.status === 'issued';
  const legacy = status === null;
  // Under practice review the accounting firm controls an issued order: cancel is not offered (Q-REV-19 A).
  const practiceControlled = status !== null && postedChangeBlocked(status);

  /** Review turned out to be on: submit this draft instead of issuing it. */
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
        {issued ? <ClosePurchaseOrderActions doc={doc} onChanged={onChanged} /> : null}
        {/* Only an unnumbered draft with no review item can be discarded here; a numbered one is abandoned through review. */}
        {discardable ? (
          <div className="contents" data-tone="danger">
            <DiscardPurchaseDocumentAction doc={doc} type="purchase_order" onDiscarded={() => onNavigate(`${ORDERS_PATH}?status=draft`)} onStale={onChanged} />
          </div>
        ) : null}
        {issued && !practiceControlled ? (
          <div className="contents" data-tone="danger">
            <VoidPurchaseDocumentAction doc={doc} type="purchase_order" onVoided={onChanged} onStale={onChanged} />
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
          onDiscarded={() => onNavigate(`${ORDERS_PATH}?status=draft`)}
        />
      ) : null}
      {draft && (legacy || (!status.item && status.capabilities.directPostAllowed)) && doc.lines.length > 0 ? (
        <IssuePurchaseOrderAction doc={doc} onIssued={onChanged} onStale={onChanged} onSubmitInstead={legacy ? undefined : submitInstead} />
      ) : null}
      {issued ? <CreateBillFromOrderAction doc={doc} /> : null}
    </>
  );
}

function Details({ doc }: { doc: PurchaseDocumentDetail }) {
  const { t } = usePurchaseTranslation();
  const dash = '—';
  const half = doc.stateHalfLabel === 'UTGST' ? t('purchase:totals.utgst') : t('purchase:totals.sgst');
  const inter = doc.taxRegime === 'inter';
  const snap = doc.supplierSnapshot;
  // Billed and Remaining only mean something once the order is issued.
  const fulfilment = doc.status === 'issued';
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
            ...(doc.godown ? [{ label: t('purchase:bill.field.godown'), value: doc.godown.name }] : []),
            ...(doc.terms
              ? [
                  {
                    label: t('purchase:order.field.terms'),
                    value: <span className="whitespace-pre-line">{doc.terms}</span>,
                  },
                ]
              : []),
            ...(doc.closedAt
              ? [
                  {
                    label: t('purchase:order.field.closedAt'),
                    value: <span className="tabular-nums">{formatDateTime(doc.closedAt)}</span>,
                  },
                ]
              : []),
            ...(doc.closeReason ? [{ label: t('purchase:order.field.closeReason'), value: doc.closeReason }] : []),
            { label: t('purchase:bill.field.createdBy'), value: doc.createdBy.name },
            {
              label: t('purchase:order.field.issuedAt'),
              value: doc.issuedAt ? <span className="tabular-nums">{formatDateTime(doc.issuedAt)}</span> : dash,
            },
          ]}
        />
        <Links doc={doc} />
      </SectionCard>

      <SectionCard title={t('purchase:summary.items')} className="overflow-hidden" bodyClassName="p-0">
        <div className="overflow-x-auto">
        <table className={`${TABLE} ${fulfilment ? 'min-w-[76rem]' : 'min-w-[64rem]'}`}>
          <caption className="sr-only">{t('purchase:order.entry.grid')}</caption>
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
              {fulfilment ? (
                <>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    {t('purchase:order.grid.billed')}
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    {t('purchase:order.grid.remaining')}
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
              const billed = line.billedQuantity ?? '0';
              // T-4216 D5: `billedPosted` counts posted bills only; the rest of `billedQuantity` sits in draft bills.
              const billedPosted = line.billedPosted ?? billed;
              const inDraft = subMoney(billed, billedPosted);
              return (
                <tr key={line.id} className="border-t border-border align-top">
                  <td className="px-3 py-2 text-center text-xs tabular-nums text-text-subtle">{line.lineNo}</td>
                  <td className="px-3 py-2">
                    <Link to={`/inventory/stock/${line.item.id}`} className={LINK_CLASS}>
                      {line.item.name}
                    </Link>
                    {line.description ? <span className="block text-xs text-text-muted">{line.description}</span> : null}
                    {line.godown ? <span className="block text-xs text-text-subtle">{line.godown.name}</span> : null}
                  </td>
                  <td className="px-3 py-2 tabular-nums">{line.hsnCode ?? dash}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{line.quantity ? `${formatQuantity(line.quantity)} ${line.item.unit}` : dash}<FreeGoods line={line} /></td>
                  {fulfilment ? (
                    <>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {line.quantity ? (
                          <>
                            {formatQuantity(billedPosted)}
                            {compareMoney(inDraft, '0') > 0 ? <span className="ml-1 text-xs text-text-muted">{t('purchase:order.inDraft', { quantity: formatQuantity(inDraft) })}</span> : null}
                          </>
                        ) : (
                          dash
                        )}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{line.quantity ? formatQuantity(subMoney(line.quantity, billed)) : dash}</td>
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

/** The bills made from this order, each a link; the order itself carries no voucher. */
function Links({ doc }: { doc: PurchaseDocumentDetail }) {
  const { t } = usePurchaseTranslation();
  const canSee = usePermission('purchase.view');
  const targets = doc.links.targets.filter((target) => target.docType === 'purchase_bill');
  if (!canSee || targets.length === 0) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-1 border-t border-border pt-3 text-sm">
      {targets.map((target) => (
        <span key={target.id} className="text-text-muted">
          {t('purchase:bill.links.target.purchase_bill')}{' '}
          <Link to={billPath(target.id)} className={LINK_CLASS}>
            {target.number ?? t('purchase:list.draft')}
          </Link>
        </span>
      ))}
    </div>
  );
}
