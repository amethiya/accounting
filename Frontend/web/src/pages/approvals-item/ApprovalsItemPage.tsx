import { findReviewDocumentType } from '@books/shared';
import type { ReviewItemDetailView, ReviewItemSummaryView, ReviewStatusView } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { ArrowLeft, Keyboard } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';

import { REVIEW_ASIDES } from './asides.js';
import { ContraReviewEditor, PaymentReviewEditor, ReceiptReviewEditor } from './BankingReviewEditors.js';
import { CreditNoteReviewEditor } from './CreditNoteReviewEditor.js';
import { DebitNoteReviewEditor } from './DebitNoteReviewEditor.js';
import { ExpenseReviewEditor } from './ExpenseReviewEditor.js';
import { ManualVoucherEditor } from './ManualVoucherEditor.js';
import { PurchaseBillReviewEditor, PurchaseOrderReviewEditor } from './PurchaseBillReviewEditor.js';
import { SalesInvoiceReviewEditor } from './SalesInvoiceReviewEditor.js';
import { ChallanReviewEditor, ProformaReviewEditor, QuotationReviewEditor, SalesOrderReviewEditor } from './SalesOrderLikeReviewEditors.js';
import { StockAdjustmentReviewEditor, StockTransferReviewEditor } from './StockReviewEditors.js';
import { useCompanyProfile } from '../../entities/company/index.js';
import {
  MANUAL_VOUCHER_DOCUMENT,
  ReviewStateBadge,
  useActingCompanyId,
  reviewIssueText,
  useInvalidateReview,
  useReviewItemDetail,
  useReviewItems,
} from '../../entities/review-item/index.js';
import { QUEUE_SORT_KEYS, ShortcutsDialog, defaultSort } from '../../entities/review-queue/index.js';
import { ApproveReviewDialog, pendingLevel, useApproveReviewItem } from '../../features/approve-review-item/index.js';
import { RejectReviewDialog, useRejectReviewItem } from '../../features/reject-review-item/index.js';
import { openReviewItem } from '../../shared/api/review.js';
import { useKeyboardShortcuts } from '../../shared/hooks/useKeyboardShortcuts.js';
import { enumLabel, useReviewTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { usePageCrumb } from '../../shared/lib/page-crumb.js';
import { ApiErrorState, Button, EmptyState, Kbd, PageContainer, PageHeader, Skeleton, toast } from '../../shared/ui/index.js';
import { ReviewComments } from '../../widgets/review-comments/index.js';
import { ReviewDiff } from '../../widgets/review-diff/index.js';
import { ReviewActionBar, ReviewDocumentLayout, ReviewNavigator, ReviewSnapshotView, WillPost } from '../../widgets/review-document/index.js';
import { ReviewPanel } from '../../widgets/review-panel/index.js';
import { ReviewTimeline } from '../../widgets/review-timeline/index.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BACK_CLASS =
  'inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
/** How many extra list pages the screen pulls to find its own item after a reload or a deep link. */
const MAX_FIND_PAGES = 20;

/** `/approvals/:itemId` (T-1103 D2): the practice's review screen, in the company's own context. */
export function ApprovalsItemPage() {
  const { itemId } = useParams();
  const { t } = useReviewTranslation();
  const companyId = useActingCompanyId();
  if (!itemId || !UUID.test(itemId) || !companyId) {
    return <EmptyState title={t('review:reviewScreen.notFound')} action={<BackLink />} />;
  }
  return <ApprovalScreen companyId={companyId} itemId={itemId} />;
}

function BackLink({ search = '' }: { search?: string }) {
  const { t } = useReviewTranslation();
  return (
    <Link to={`/approvals${search}`} className={`${BACK_CLASS} max-md:hidden`}>
      <ArrowLeft aria-hidden="true" className="h-4 w-4" />
      {t('review:approvals.screen.back')}
    </Link>
  );
}

/** The detail view shaped as the status the shared review panel reads. */
function toPanelStatus(detail: ReviewItemDetailView): ReviewStatusView & { item: ReviewItemSummaryView } {
  const { item } = detail;
  return {
    item,
    policy: { policy: item.policy, source: item.policySource, route: item.route, routeFallback: item.routeFallback, managingFirm: detail.managingFirm },
    capabilities: detail.capabilities,
  };
}

function ApprovalScreen({ companyId, itemId }: { companyId: string; itemId: string }) {
  const { t } = useReviewTranslation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const search = useMemo(() => {
    const qs = params.toString();
    return qs ? `?${qs}` : '';
  }, [params]);

  const sortRaw = /^([a-zA-Z]+):(asc|desc)$/.exec(params.get('sort') ?? '');
  const sortKey = QUEUE_SORT_KEYS.find((k) => k === sortRaw?.[1]);
  const sort = sortKey && sortRaw ? { key: sortKey, dir: sortRaw[2] as 'asc' | 'desc' } : defaultSort('submitted');
  const q = (params.get('q') ?? '').trim();

  const profile = useCompanyProfile(companyId);
  const detail = useReviewItemDetail(itemId);
  const invalidate = useInvalidateReview();
  const list = useReviewItems({ awaiting: 'me', state: ['submitted'], ...(q.length >= 2 ? { search: q } : {}), sort: `${sort.key}:${sort.dir}` });
  const approve = useApproveReviewItem();
  const reject = useRejectReviewItem();

  const [approveOpen, setApproveOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [commentSignal, setCommentSignal] = useState(0);
  const [moving, setMoving] = useState(false);

  const rows = list.rows;
  const index = rows.findIndex((r) => r.id === itemId);
  const companyName = profile.data?.name ?? t('review:approvals.thisCompany');

  // After a reload or a deep link the item may be on a later page: pull pages until it appears.
  const pagesFetched = list.data?.pages.length ?? 0;
  useEffect(() => {
    if (index < 0 && !list.isLoading && list.hasNextPage && !list.isFetchingNextPage && pagesFetched < MAX_FIND_PAGES) {
      void list.fetchNextPage();
    }
  }, [index, list, pagesFetched]);

  // Opening the screen starts the review, once per item (T-1001 #3).
  const openedFor = useRef<string | null>(null);
  const openMutation = useMutation({ mutationFn: () => openReviewItem(itemId), onSuccess: () => void invalidate() });
  const openRef = useRef(openMutation.mutate);
  openRef.current = openMutation.mutate;
  const canOpen = detail.data?.capabilities.canOpen ?? false;
  useEffect(() => {
    if (canOpen && openedFor.current !== itemId) {
      openedFor.current = itemId;
      openRef.current();
    }
  }, [canOpen, itemId]);

  useEffect(() => {
    document.querySelector('main')?.scrollTo({ top: 0 });
    setEditing(false);
    setApproveOpen(false);
    setRejectOpen(false);
  }, [itemId]);

  const goTo = useCallback(
    (target: ReviewItemSummaryView) => {
      void navigate(`/approvals/${target.id}${search}`, { replace: true });
    },
    [navigate, search],
  );

  const findNext = useCallback(async (): Promise<ReviewItemSummaryView | null> => {
    if (index < 0) return null;
    const next = rows[index + 1];
    if (next) return next;
    if (!list.hasNextPage) return null;
    const result = await list.fetchNextPage();
    const all = result.data?.pages.flatMap((p) => p.data) ?? [];
    return all[index + 1] ?? null;
  }, [index, rows, list]);

  const findPrevious = useCallback((): ReviewItemSummaryView | null => (index > 0 ? (rows[index - 1] ?? null) : null), [index, rows]);

  const step = useCallback(
    async (direction: 'next' | 'previous') => {
      if (moving) return;
      setMoving(true);
      try {
        const target = direction === 'next' ? await findNext() : findPrevious();
        if (target) goTo(target);
      } finally {
        setMoving(false);
      }
    },
    [moving, findNext, findPrevious, goTo],
  );

  /** After an action: the screen moves to the next waiting document (or back), and every review read reloads. */
  const moveOn = useCallback(async () => {
    const target = (await findNext()) ?? findPrevious();
    await invalidate();
    if (target) goTo(target);
    else void navigate(`/approvals${search}`, { replace: true });
  }, [findNext, findPrevious, invalidate, goTo, navigate, search]);

  const data = detail.data;
  const item = data?.item;
  usePageCrumb(item ? (item.documentNumber ?? item.description ?? null) : null);
  const caps = data?.capabilities;
  // The per-type editors the screen can open (T-1103 D2, T-1208 D5); a type without one shows Edit disabled.
  const editor =
    item?.documentType === MANUAL_VOUCHER_DOCUMENT
      ? ManualVoucherEditor
      : item?.documentType === 'stock_transfer'
        ? StockTransferReviewEditor
        : item?.documentType === 'stock_adjustment'
          ? StockAdjustmentReviewEditor
          : item?.documentType === 'sales_invoice'
            ? SalesInvoiceReviewEditor
            : item?.documentType === 'quotation'
              ? QuotationReviewEditor
              : item?.documentType === 'proforma_invoice'
                ? ProformaReviewEditor
              : item?.documentType === 'sales_order'
                ? SalesOrderReviewEditor
                : item?.documentType === 'delivery_challan'
                  ? ChallanReviewEditor
                  : item?.documentType === 'credit_note'
                    ? CreditNoteReviewEditor
                    : item?.documentType === 'purchase_bill'
                      ? PurchaseBillReviewEditor
                      : item?.documentType === 'purchase_order'
                        ? PurchaseOrderReviewEditor
                        : item?.documentType === 'debit_note'
                          ? DebitNoteReviewEditor
                          : item?.documentType === 'expense'
                            ? ExpenseReviewEditor
                            : item?.documentType === 'receipt'
                              ? ReceiptReviewEditor
                              : item?.documentType === 'payment'
                                ? PaymentReviewEditor
                                : item?.documentType === 'contra'
                                  ? ContraReviewEditor
                                  : undefined;
  const typeLabel = item ? enumLabel(t, 'reviewDocumentType', item.documentType as never) : '';
  const blocking = data?.validation?.blocking ?? [];
  const firstBlock = blocking[0];
  const blockedReason = firstBlock ? t('review:reviewScreen.blocked', { reason: reviewIssueText(firstBlock.reason, firstBlock.params) }) : null;
  const canEdit = caps?.editMode === 'reviewer';
  const editUnavailable = canEdit && !editor ? t('review:reviewScreen.edit.inModule', { module: typeLabel }) : null;
  const moduleKnown = item ? findReviewDocumentType(item.documentType) !== undefined : true;

  const startApprove = useCallback(() => {
    if (caps?.canApprove && blocking.length === 0 && !moving) setApproveOpen(true);
  }, [caps?.canApprove, blocking.length, moving]);

  useKeyboardShortcuts(
    {
      a: startApprove,
      r: () => caps?.canReject && setRejectOpen(true),
      e: () => canEdit && editor && setEditing(true),
      c: () => caps?.canComment && setCommentSignal((n) => n + 1),
      j: () => void step('next'),
      k: () => void step('previous'),
      Escape: () => void navigate(`/approvals${search}`),
      '?': () => setHelpOpen(true),
    },
    !editing && !!data,
  );

  if (detail.error) {
    return (
      <div className="flex flex-col gap-4">
        <BackLink search={search} />
        <ApiErrorState error={detail.error} onRetry={() => void detail.refetch()} what={t('review:reviewScreen.what')} />
      </div>
    );
  }
  if (!data || !item || !caps) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const title = item.documentNumber ?? item.description ?? typeLabel;
  const Editor = editing ? editor : undefined;
  const Aside = REVIEW_ASIDES[item.documentType];

  const preview = data.voucherPreview;
  const summary = {
    client: companyName,
    documentType: typeLabel,
    date: item.documentDate,
    amount: item.amount,
    number: item.documentNumber ?? item.voucher?.number ?? null,
    totalDebit: preview?.totalDebit ?? null,
    totalCredit: preview?.totalCredit ?? null,
    level: pendingLevel(item.approval),
  };

  async function confirmApprove() {
    let result;
    try {
      result = await approve.mutateAsync({ id: itemId, body: { expectedVersion: item?.version ?? 1, confirmed: true } });
    } catch (error) {
      // The item may have moved on under us (a version or state conflict): reload it so the screen shows the truth.
      void invalidate();
      throw error;
    }
    const number = result.voucher?.number;
    const approval = result.item.state === 'submitted' ? result.item.approval : null;
    toast({
      tone: 'success',
      title: approval
        ? t('review:reviewScreen.levelApproved', { done: approval.done, total: approval.total })
        : number ? t('review:reviewScreen.approved', { number }) : t('review:reviewScreen.approvedNoNumber'),
    });
    await moveOn();
  }

  async function submitReject(comment: string) {
    try {
      await reject.mutateAsync({ id: itemId, body: { expectedVersion: item?.version ?? 1, comment } });
    } catch (error) {
      void invalidate();
      throw error;
    }
    toast({ tone: 'success', title: t('review:approvals.screen.returned') });
    await moveOn();
  }

  return (
    <PageContainer width="wide">
      <BackLink search={search} />
      <PageHeader
        title={editing ? t('review:reviewScreen.edit.title') : title}
        description={
          editing
            ? t('review:reviewScreen.edit.description', { client: companyName })
            : `${companyName} · ${typeLabel} · ${formatDate(item.documentDate)}`
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ReviewStateBadge state={item.state} size="md" />
            {editing ? null : (
              <ReviewNavigator
                busy={moving || approve.isPending || reject.isPending}
                position={index >= 0 ? { index, total: rows.length, hasMore: list.hasNextPage } : null}
                onPrevious={index > 0 ? () => void step('previous') : null}
                onNext={index >= 0 && (index < rows.length - 1 || list.hasNextPage) ? () => void step('next') : null}
              />
            )}
            <Button type="button" variant="ghost" size="sm" onClick={() => setHelpOpen(true)}>
              <Keyboard aria-hidden="true" className="h-4 w-4" />
              {t('review:inbox.shortcuts')}
              <Kbd>?</Kbd>
            </Button>
          </div>
        }
      />

      {Editor ? (
        <Editor
          item={item}
          companyId={companyId}
          onSaved={() => {
            setEditing(false);
            void invalidate();
            toast({ tone: 'success', title: t('review:reviewScreen.edit.saved') });
          }}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <>
          <ReviewDocumentLayout
            showPanelSignal={commentSignal}
            decision={
              <ReviewActionBar
            canApprove={caps.canApprove}
            approveBlockedReason={blockedReason}
            canReject={caps.canReject}
            canEdit={canEdit && moduleKnown}
            editUnavailableReason={editUnavailable}
            busy={moving || approve.isPending || reject.isPending}
            onApprove={startApprove}
            onReject={() => setRejectOpen(true)}
            onEdit={() => editor && setEditing(true)}
              />
            }
            aside={Aside ? <Aside documentId={item.documentId} companyId={companyId} /> : null}
            document={
              <ReviewSnapshotView
                snapshot={data.snapshot}
                documentType={item.documentType}
                previousSnapshot={data.previousSnapshot}
                renderChanges={(before, after) => <ReviewDiff before={before} after={after} documentType={item.documentType} />}
              />
            }
            willPost={<WillPost preview={data.voucherPreview} validation={data.validation} snapshot={data.snapshot} documentType={item.documentType} />}
            panel={
              <ReviewPanel
                status={toPanelStatus(data)}
                focusCommentsSignal={commentSignal}
                layout="stacked"
                timeline={<ReviewTimeline itemId={itemId} renderDiff={(before, after) => <ReviewDiff before={before} after={after} documentType={item.documentType} />} />}
                comments={<ReviewComments itemId={itemId} capabilities={caps} />}
              />
            }
          />
        </>
      )}

      <ApproveReviewDialog open={approveOpen} onOpenChange={setApproveOpen} summary={summary} onConfirm={confirmApprove} />
      <RejectReviewDialog open={rejectOpen} onOpenChange={setRejectOpen} onSubmit={submitReject} />
      <ShortcutsDialog open={helpOpen} onOpenChange={setHelpOpen} scope="screen" />
    </PageContainer>
  );
}
