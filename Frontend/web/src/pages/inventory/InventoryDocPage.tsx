import type { AdjustmentDetail, ReviewStatusView, StockWarning, TransferDetail } from '@books/shared';
import { ArrowLeft, Pencil } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';

import { InventoryDocReviewPanel } from './InventoryDocReviewPanel.js';
import {
  InventoryDocStatusBadge,
  StockWarnings,
  inventoryDocBase,
  inventoryDocPath,
  totalsByUnit,
  useInventoryDoc,
} from '../../entities/inventory-doc/index.js';
import type { InventoryEntryExtra, InventoryEntryOutcome } from '../../entities/inventory-doc/index.js';
import { isReviewConflict, postedChangeBlocked, useFetchReviewStatus, useReviewStatus, useReviewerName } from '../../entities/review-item/index.js';
import { QuantityCell } from '../../entities/stock/index.js';
import { DiscardInventoryDocAction } from '../../features/discard-inventory-doc/index.js';
import { PostInventoryDocAction } from '../../features/post-inventory-doc/index.js';
import type { PostSummary } from '../../features/post-inventory-doc/index.js';
import { useSubmitForReview } from '../../features/submit-for-review/index.js';
import { VoidInventoryDocAction } from '../../features/void-inventory-doc/index.js';
import { ApiError } from '../../shared/api/client.js';
import type { InventoryDocKind } from '../../shared/api/inventory.js';
import { enumLabel, translateApiError, useInventoryTranslation, useReviewTranslation } from '../../shared/i18n/index.js';
import { formatDate, formatDateTime } from '../../shared/lib/dates.js';
import { formatRate } from '../../shared/lib/money.js';
import { usePageCrumb } from '../../shared/lib/page-crumb.js';
import {
  Alert,
  ApiErrorState,
  Button,
  Can,
  DescriptionList,
  FadeIn,
  LotList,
  PageHeader,
  SectionCard,
  Skeleton,
  StatusChip,
  toast,
  useMediaQuery,
} from '../../shared/ui/index.js';
import { ReviewActions } from '../../widgets/review-panel/index.js';
import { StockAdjustmentEntry } from '../../widgets/stock-adjustment-entry/index.js';
import { StockTransferEntry } from '../../widgets/stock-transfer-entry/index.js';

const LINK_CLASS =
  'font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const BACK_CLASS =
  'inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

const DOCUMENT_TYPE: Record<InventoryDocKind, 'stock_transfer' | 'stock_adjustment'> = { transfer: 'stock_transfer', adjustment: 'stock_adjustment' };

interface ArrivalState {
  warnings?: StockWarning[] | undefined;
  outcome?: InventoryEntryOutcome | undefined;
  changedId?: string | undefined;
  reviewer?: string | undefined;
  submitError?: string | undefined;
}

type Detail = TransferDetail | AdjustmentDetail;

/**
 * `/inventory/{transfers,adjustments}/new` and `/…/:id` (T-1208 D1/D4): the entry form for a new document, or the
 * document with its actions per permission and review state. A draft or returned document is edited in place.
 */
export function InventoryDocPage({ kind }: { kind: InventoryDocKind }) {
  const { id } = useParams();
  return id ? <ViewDoc kind={kind} id={id} /> : <NewDoc kind={kind} />;
}

function useArrivalNavigate(kind: InventoryDocKind) {
  const navigate = useNavigate();
  return (doc: Detail, outcome: InventoryEntryOutcome, extra?: InventoryEntryExtra) => {
    void navigate(inventoryDocPath(kind, doc.id), { state: { outcome, changedId: doc.id, ...extra } satisfies ArrivalState });
  };
}

function NewDoc({ kind }: { kind: InventoryDocKind }) {
  const { t } = useInventoryTranslation();
  const navigate = useNavigate();
  const done = useArrivalNavigate(kind);
  const back = inventoryDocBase(kind);
  return (
    <div className="flex flex-col gap-6">
      <Link to={back} className={`${BACK_CLASS} max-md:hidden`}>
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        {t(`inventory:docs.back.${kind}`)}
      </Link>
      <PageHeader title={t(`inventory:docs.entry.title.new.${kind}`)} description={t(`inventory:docs.entry.description.${kind}`)} />
      {kind === 'transfer' ? (
        <StockTransferEntry mode="create" onDone={done} onCancel={() => void navigate(back)} />
      ) : (
        <StockAdjustmentEntry mode="create" onDone={done} onCancel={() => void navigate(back)} />
      )}
    </div>
  );
}

function ViewDoc({ kind, id }: { kind: InventoryDocKind; id: string }) {
  const { t } = useInventoryTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [search, setSearch] = useSearchParams();
  const wide = useMediaQuery('(min-width: 1024px)');
  const arrival = (location.state as ArrivalState | null) ?? {};
  const [submittedTo, setSubmittedTo] = useState<string | null>(null);
  const query = useInventoryDoc(kind, id);
  const doc = query.data;
  usePageCrumb(doc ? (doc.number ?? t('inventory:docs.list.draft')) : null);
  const type = DOCUMENT_TYPE[kind];

  const statusQuery = useReviewStatus(type, id, doc !== undefined);
  // A 404 means the document is not reviewable after all: fall back to the plain actions.
  const notReviewable = statusQuery.error instanceof ApiError && statusQuery.error.status === 404;
  const status = statusQuery.data;
  const reviewItem = status?.item ? (status as ReviewStatusView & { item: NonNullable<ReviewStatusView['item']> }) : null;
  const editing = search.get('edit') === '1';
  const setEditing = (on: boolean) => setSearch(on ? { edit: '1' } : {}, { replace: true });

  if (query.error) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t(`inventory:docs.view.what.${kind}`)} />;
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
  // Read-only for the author while the document is with the reviewer (`editMode` null); the server enforces it too.
  const editAllowed = doc.status === 'draft' && statusReady && (status === undefined || status.capabilities.editMode !== null);
  // A draft that already has a review item is posted or submitted through the review actions only (T-1208 D4).
  const directActionsAllowed = status === undefined || (!status.item && status.capabilities.directPostAllowed);
  const title = `${t(`inventory:docs.view.type.${kind}`)} · ${doc.number ?? t('inventory:docs.list.draft')}`;

  if (editing && editAllowed) {
    const stopEditing = () => setEditing(false);
    return (
      <div className="flex flex-col gap-4">
        <button type="button" onClick={stopEditing} className={BACK_CLASS}>
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          {t('inventory:docs.view.backToDocument')}
        </button>
        <PageHeader title={t(`inventory:docs.entry.title.edit.${kind}`)} description={t('inventory:docs.entry.description.edit')} />
        {kind === 'transfer' ? (
          <StockTransferEntry
            mode="edit"
            directActionsAllowed={directActionsAllowed}
            doc={doc as TransferDetail}
            onDone={(_saved, outcome, extra) => {
              stopEditing();
              reload();
              toast({ tone: 'success', title: t('inventory:docs.toast.saved') });
              void navigate(`${inventoryDocPath(kind, id)}`, { replace: true, state: { outcome, changedId: id, ...extra } satisfies ArrivalState });
            }}
            onCancel={stopEditing}
            onReload={reload}
          />
        ) : (
          <StockAdjustmentEntry
            mode="edit"
            directActionsAllowed={directActionsAllowed}
            doc={doc as AdjustmentDetail}
            onDone={(_saved, outcome, extra) => {
              stopEditing();
              reload();
              toast({ tone: 'success', title: t('inventory:docs.toast.saved') });
              void navigate(`${inventoryDocPath(kind, id)}`, { replace: true, state: { outcome, changedId: id, ...extra } satisfies ArrivalState });
            }}
            onCancel={stopEditing}
            onReload={reload}
          />
        )}
      </div>
    );
  }

  const names = {
    item: (itemId: string) => doc.lines.find((l) => l.item.id === itemId)?.item.name,
    godown: (godownId: string) =>
      kind === 'adjustment'
        ? (doc as AdjustmentDetail).lines.find((l) => l.godown.id === godownId)?.godown.name
        : [doc.fromGodown, doc.toGodown].find((g) => g?.id === godownId)?.name,
  };

  return (
    <FadeIn className="flex flex-col gap-4">
      <Link to={inventoryDocBase(kind)} state={{ changedId: arrival.changedId ?? id }} className={`${BACK_CLASS} max-md:hidden`}>
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        {t(`inventory:docs.back.${kind}`)}
      </Link>

      <PageHeader
        title={title}
        meta={<InventoryDocStatusBadge status={doc.status} />}
        {...(doc.narration ? { description: doc.narration } : {})}
        actions={
          <Actions
            kind={kind}
            doc={doc}
            status={status ?? null}
            statusReady={statusReady}
            editAllowed={editAllowed}
            onEdit={() => setEditing(true)}
            onChanged={reload}
            onSubmitted={(reviewer) => setSubmittedTo(reviewer)}
            onNavigate={(to) => void navigate(to)}
          />
        }
      />

      {arrival.outcome === 'posted' && doc.number ? <Alert tone="success" title={t('inventory:docs.view.postedAs', { number: doc.number })} /> : null}
      {arrival.outcome === 'draft' ? <Alert tone="success" title={t('inventory:docs.view.draftSaved')} /> : null}
      {arrival.outcome === 'edited' ? <Alert tone="success" title={t('inventory:docs.view.edited')} /> : null}
      <ReviewNotices
        submittedTo={reviewItem?.item.state === 'submitted' ? (submittedTo ?? (arrival.outcome === 'submitted' ? (arrival.reviewer ?? '') : null)) : null}
        submitError={arrival.submitError}
        statusFailed={Boolean(statusQuery.error) && !notReviewable}
        onRetry={() => void statusQuery.refetch()}
        needsReview={doc.status === 'draft' && Boolean(status) && !status?.item && Boolean(status?.capabilities.canSubmit) && !status?.capabilities.directPostAllowed}
        withReviewer={Boolean(reviewItem) && reviewItem?.item.state === 'submitted' && !status?.capabilities.canWithdraw}
      />
      {arrival.outcome === 'posted' && doc.status === 'posted' && arrival.warnings && arrival.warnings.length > 0 ? <StockWarnings warnings={arrival.warnings} names={names} /> : null}
      {doc.status === 'draft' ? <StockWarnings warnings={doc.warnings} names={names} /> : null}
      {doc.status === 'voided' ? (
        <Alert tone="warning" title={t('inventory:docs.view.voided.title')} description={t('inventory:docs.view.voided.body', { reason: doc.voidReason ?? '' })} />
      ) : null}
      {doc.status === 'discarded' ? <Alert tone="info" title={t('inventory:docs.view.discarded')} /> : null}

      <div className={reviewItem && wide ? 'grid grid-cols-[minmax(0,1fr)_24rem] items-start gap-4' : 'flex flex-col gap-4'}>
        <div className="min-w-0">
          <Details kind={kind} doc={doc} />
        </div>
        {reviewItem ? <InventoryDocReviewPanel status={reviewItem} /> : null}
      </div>
    </FadeIn>
  );
}

interface ReviewNoticesProps {
  submittedTo: string | null;
  submitError: string | undefined;
  statusFailed: boolean;
  onRetry: () => void;
  needsReview: boolean;
  withReviewer: boolean;
}

/** The review-related banners of the document page, in the review namespace's words (shared with the voucher page). */
function ReviewNotices({ submittedTo, submitError, statusFailed, onRetry, needsReview, withReviewer }: ReviewNoticesProps) {
  const { t } = useReviewTranslation();
  return (
    <>
      {submittedTo !== null ? <Alert tone="success" title={t('review:page.submitted', { reviewer: submittedTo })} /> : null}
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
  kind: InventoryDocKind;
  doc: Detail;
  status: ReviewStatusView | null;
  statusReady: boolean;
  editAllowed: boolean;
  onEdit: () => void;
  onChanged: () => void;
  onSubmitted: (reviewer: string) => void;
  onNavigate: (to: string) => void;
}

function Actions({ kind, doc, status, statusReady, editAllowed, onEdit, onChanged, onSubmitted, onNavigate }: ActionsProps) {
  const { t } = useInventoryTranslation();
  const submitMutation = useSubmitForReview();
  const fetchStatus = useFetchReviewStatus();
  const reviewerName = useReviewerName();
  const draft = doc.status === 'draft';
  const posted = doc.status === 'posted';
  const legacy = status === null;
  // Under practice review the accounting firm controls a posted document: void is not offered (T-1005 / Q-REV-19 A).
  const practiceControlled = status !== null && postedChangeBlocked(status);
  const listPath = `${inventoryDocBase(kind)}?status=draft`;

  const summary: PostSummary = {
    date: doc.date,
    godowns: kind === 'transfer' ? [doc.fromGodown?.name ?? '', doc.toGodown?.name ?? ''] : [...new Set((doc as AdjustmentDetail).lines.map((l) => l.godown.name))],
    lineCount: doc.lines.length,
    totals:
      kind === 'transfer'
        ? totalsByUnit(doc.lines.map((l) => ({ unit: l.item.unit, quantity: l.quantity })))
        : (['in', 'out'] as const).flatMap((d) =>
            totalsByUnit((doc as AdjustmentDetail).lines.filter((l) => l.direction === d).map((l) => ({ unit: l.item.unit, quantity: l.quantity }))).map((x) => ({
              ...x,
              label: t(`inventory:docs.direction.${d}`),
            })),
          ),
    warnings: doc.warnings,
    names: {
      item: (itemId) => doc.lines.find((l) => l.item.id === itemId)?.item.name,
      godown: (godownId) =>
        kind === 'adjustment' ? (doc as AdjustmentDetail).lines.find((l) => l.godown.id === godownId)?.godown.name : [doc.fromGodown, doc.toGodown].find((g) => g?.id === godownId)?.name,
    },
  };

  /** Review turned out to be on: submit this draft instead of posting it. */
  async function submitInstead() {
    const current = await fetchStatus(DOCUMENT_TYPE[kind], doc.id);
    try {
      await submitMutation.mutateAsync({ documentType: DOCUMENT_TYPE[kind], documentId: doc.id, documentVersion: doc.version });
      onSubmitted(reviewerName.ofStatus(current));
      onChanged();
    } catch (error) {
      toast({ tone: 'danger', title: isReviewConflict(error) ? t('inventory:docs.toast.stale') : translateApiError(error) });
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
            <Can permission="inventory.edit">
              <Button type="button" variant="outline" onClick={onEdit}>
                <Pencil aria-hidden="true" className="h-4 w-4" />
                {t('inventory:docs.action.edit')}
              </Button>
            </Can>
          ) : null}
          {legacy || !status.item ? (
            <DiscardInventoryDocAction kind={kind} doc={doc} onDiscarded={() => onNavigate(listPath)} onStale={onChanged} />
          ) : null}
          {!legacy ? (
            <ReviewActions
              status={status}
              documentType={DOCUMENT_TYPE[kind]}
              documentId={doc.id}
              documentVersion={doc.version}
              onChanged={onChanged}
              onSubmitted={onSubmitted}
              onDiscarded={() => onNavigate(listPath)}
            />
          ) : null}
          {(legacy || (!status.item && status.capabilities.directPostAllowed)) && doc.lines.length > 0 ? (
            <PostInventoryDocAction
              kind={kind}
              doc={doc}
              summary={summary}
              onPosted={onChanged}
              onStale={onChanged}
              onSubmitInstead={legacy ? undefined : submitInstead}
            />
          ) : null}
        </>
      ) : null}
      {posted && !practiceControlled ? <VoidInventoryDocAction kind={kind} doc={doc} onVoided={onChanged} onStale={onChanged} /> : null}
    </>
  );
}

const TABLE = 'w-full border-collapse text-sm';

function Details({ kind, doc }: { kind: InventoryDocKind; doc: Detail }) {
  const { t } = useInventoryTranslation();
  const dash = '—';
  const adjustment = kind === 'adjustment' ? (doc as AdjustmentDetail) : null;
  const showCost = adjustment !== null && adjustment.valuesVisible;
  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-lg border border-border bg-surface p-5 shadow-card">
        <DescriptionList
          items={[
            { label: t('inventory:docs.view.field.status'), value: <InventoryDocStatusBadge status={doc.status} /> },
            { label: t('inventory:docs.view.field.number'), value: doc.number ?? <span className="text-text-muted">{t('inventory:docs.list.draft')}</span> },
            { label: t('inventory:docs.view.field.date'), value: <span className="tabular-nums">{formatDate(doc.date)}</span> },
            ...(kind === 'transfer'
              ? [{ label: t('inventory:docs.view.field.route'), value: `${doc.fromGodown?.name ?? dash} → ${doc.toGodown?.name ?? dash}` }]
              : []),
            { label: t('inventory:docs.view.field.narration'), value: doc.narration ?? dash },
            { label: t('inventory:docs.view.field.createdBy'), value: doc.createdBy.name },
            { label: t('inventory:docs.view.field.postedAt'), value: doc.postedAt ? <span className="tabular-nums">{formatDateTime(doc.postedAt)}</span> : dash },
          ]}
        />
      </div>

      <SectionCard title={t('inventory:docs.view.items.title')} bodyClassName="overflow-x-auto p-0">
        <table className={`${TABLE} ${adjustment ? 'min-w-[44rem]' : 'min-w-[30rem]'}`}>
          <caption className="sr-only">{t('inventory:docs.view.lines.caption')}</caption>
          <thead className="bg-header text-xs font-semibold text-header-foreground">
            <tr>
              <th scope="col" className="w-10 px-3 py-2 text-center font-medium">
                {t('inventory:docs.entry.grid.number')}
              </th>
              <th scope="col" className="px-3 py-2 text-left font-medium">
                {t('inventory:docs.entry.grid.item')}
              </th>
              {adjustment ? (
                <>
                  <th scope="col" className="px-3 py-2 text-left font-medium">
                    {t('inventory:docs.entry.grid.godown')}
                  </th>
                  <th scope="col" className="px-3 py-2 text-left font-medium">
                    {t('inventory:docs.entry.grid.direction')}
                  </th>
                </>
              ) : null}
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {t('inventory:docs.entry.grid.quantity')}
              </th>
              {showCost ? (
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  {t('inventory:docs.entry.grid.unitCost')}
                </th>
              ) : null}
              {adjustment ? (
                <th scope="col" className="px-3 py-2 text-left font-medium">
                  {t('inventory:docs.entry.grid.reason')}
                </th>
              ) : null}
              <th scope="col" className="px-3 py-2 text-left font-medium">
                {t('inventory:docs.entry.grid.narration')}
              </th>
            </tr>
          </thead>
          <tbody>
            {doc.lines.map((line) => {
              const a = adjustment ? adjustment.lines.find((l) => l.lineNo === line.lineNo) : undefined;
              return (
                <tr key={line.lineNo} className="border-t border-border align-top">
                  <td className="px-3 py-2 text-center text-xs tabular-nums text-text-subtle">{line.lineNo}</td>
                  <td className="px-3 py-2">
                    <Link to={`/inventory/stock/${line.item.id}`} className={LINK_CLASS}>
                      {line.item.name}
                    </Link>
                    {line.item.code ? <span className="block text-xs text-text-subtle">{line.item.code}</span> : null}
                    <LotList lots={line.lots} />
                  </td>
                  {a ? (
                    <>
                      <td className="px-3 py-2">{a.godown.name}</td>
                      <td className="px-3 py-2">
                        <StatusChip tone={a.direction === 'in' ? 'success' : 'warning'}>{t(`inventory:docs.direction.${a.direction}`)}</StatusChip>
                      </td>
                    </>
                  ) : null}
                  <td className="px-3 py-2 text-right">
                    <QuantityCell value={line.quantity} unit={line.item.unit} />
                  </td>
                  {showCost ? (
                    <td className="px-3 py-2 text-right tabular-nums">{a?.direction === 'in' && a.unitCost ? formatRate(a.unitCost) : dash}</td>
                  ) : null}
                  {a ? <td className="px-3 py-2">{enumLabel(t, 'stockAdjustmentReason', a.reason)}</td> : null}
                  <td className="px-3 py-2 text-text-muted">{line.narration ?? ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </SectionCard>
    </div>
  );
}
