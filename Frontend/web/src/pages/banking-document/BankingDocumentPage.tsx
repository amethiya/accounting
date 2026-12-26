import type {
  BankingDocumentDetail,
  BankingIssue,
  ReviewStatusView,
} from "@books/shared";
import { ArrowLeft, Pencil } from "lucide-react";
import { useState } from "react";
import {
  Link,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";

import { BankingReviewPanel } from "./BankingReviewPanel.js";
import { ChequeStatusChip } from "../../entities/bank-cheque/index.js";
import {
  AdvanceBadge,
  BankingIssuesBanner,
  BankingNumber,
  BankingStatusChip,
  BankingSummaryCard,
  InstrumentChip,
  SettlementStatusChip,
  bankingDocumentPath,
  bankingListPath,
  bankingReviewType,
  isUnderReview,
  useBankingDocument,
} from "../../entities/banking-document/index.js";
import { reconMatchPath } from "../../entities/recon-match/index.js";
import {
  isReviewConflict,
  postedChangeBlocked,
  practiceControlledForCaller,
  useFetchReviewStatus,
  useReviewStatus,
  useReviewerName,
} from "../../entities/review-item/index.js";
import { BounceChequeDialog } from "../../features/bounce-cheque/index.js";
import { DiscardBankingAction } from "../../features/discard-banking-document/index.js";
import { PostBankingAction } from "../../features/post-banking-document/index.js";
import { PrintChequeAction } from "../../features/print-cheque/index.js";
import { PrintPdfMenu } from "../../features/print-pdf/index.js";
import { ReallocateBankingAction } from "../../features/reallocate-banking-document/index.js";
import { SettleRemainingNotice } from "../../features/settle-balance/index.js";
import { useSubmitForReview } from "../../features/submit-for-review/index.js";
import { VoidBankingAction } from "../../features/void-banking-document/index.js";
import type { BankingKind } from "../../shared/api/banking.js";
import { ApiError } from "../../shared/api/client.js";
import { fetchBankingPdf } from "../../shared/api/printing.js";
import { usePermission } from "../../shared/hooks/usePermission.js";
import {
  enumLabel,
  translateApiError,
  useBankingTranslation,
} from "../../shared/i18n/index.js";
import { formatDate, formatDateTime } from "../../shared/lib/dates.js";
import { formatMoney, isPositiveMoney } from "../../shared/lib/money.js";
import { usePageCrumb } from "../../shared/lib/page-crumb.js";
import { useSessionStore } from "../../shared/model/session.store.js";
import {
  Alert,
  ApiErrorState,
  Button,
  Can,
  DescriptionList,
  FadeIn,
  MoreActions,
  PageContainer,
  PageHeader,
  SectionCard,
  Skeleton,
  StatusChip,
  toast,
  useMediaQuery,
} from "../../shared/ui/index.js";
import { BankingDocumentEntry } from "../../widgets/banking-document-entry/index.js";
import type { BankingEntryOutcome } from "../../widgets/banking-document-entry/index.js";
import { RecordHistoryButton } from "../../widgets/record-history/index.js";
import { ReviewActions } from "../../widgets/review-panel/index.js";

type BankingT = ReturnType<typeof useBankingTranslation>["t"];
const backLabel = (t: BankingT, kind: BankingKind): string =>
  kind === "payments"
    ? t("banking:view.backPayments")
    : kind === "contras"
      ? t("banking:view.backContras")
      : t("banking:view.backReceipts");

const newTitle = (t: BankingT, kind: BankingKind): string =>
  kind === "payments"
    ? t("banking:entry.title.newPayment")
    : kind === "contras"
      ? t("banking:entry.title.newContra")
      : t("banking:entry.title.newReceipt");
const newDescription = (t: BankingT, kind: BankingKind): string =>
  kind === "payments"
    ? t("banking:entry.description.newPayment")
    : kind === "contras"
      ? t("banking:entry.description.newContra")
      : t("banking:entry.description.newReceipt");
const editTitle = (t: BankingT, kind: BankingKind): string =>
  kind === "payments"
    ? t("banking:entry.title.editPayment")
    : kind === "contras"
      ? t("banking:entry.title.editContra")
      : t("banking:entry.title.editReceipt");

const LINK_CLASS =
  "font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const BACK_CLASS =
  "inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const TABLE = "w-full border-collapse text-sm";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A cheque can be written for a payment that stands or is about to. */
const draftOrPosted = (doc: BankingDocumentDetail): boolean => doc.status === "draft" || doc.status === "posted";

interface ArrivalState {
  warnings?: BankingIssue[] | undefined;
  outcome?: BankingEntryOutcome | undefined;
  changedId?: string | undefined;
  reviewer?: string | undefined;
  number?: string | null | undefined;
  submitError?: string | undefined;
}

/**
 * `/banking/receipts|payments/new` and `/:id` (T-1611 D1): the entry form for a new document, or the document with its actions per
 * permission and review state. A draft or returned document is edited in place.
 */
export function BankingDocumentPage({ kind }: { kind: BankingKind }) {
  const { id } = useParams();
  return id ? (
    <ViewDocument kind={kind} id={id} />
  ) : (
    <NewDocument kind={kind} />
  );
}

/** The invoice, bill or expense a prefilled "Record receipt/payment" was opened from, or null (only known target types, never a free path). */
function returnPathOf(allocate: string | null): string | null {
  if (!allocate) return null;
  const [type, targetId] = allocate.split(":");
  if (!targetId || !UUID.test(targetId)) return null;
  if (type === "sales_invoice") return `/sales/invoices/${targetId}`;
  if (type === "purchase_bill") return `/purchase/bills/${targetId}`;
  if (type === "expense") return `/expenses/${targetId}`;
  return null;
}

function NewDocument({ kind }: { kind: BankingKind }) {
  const { t } = useBankingTranslation();
  const navigate = useNavigate();
  // "Record receipt/payment" from an invoice, bill or expense arrives with the party and the document in the query (T-1612 D3).
  const [search] = useSearchParams();
  const partyId = search.get("partyId");
  const prefill =
    partyId && UUID.test(partyId)
      ? { partyId, allocate: search.get("allocate") }
      : undefined;
  const returnPath = prefill ? returnPathOf(prefill.allocate) : null;
  return (
    <PageContainer>
      <Link to={bankingListPath(kind)} className={`${BACK_CLASS} max-md:hidden`}>
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        {backLabel(t, kind)}
      </Link>
      <PageHeader
        title={newTitle(t, kind)}
        description={newDescription(t, kind)}
      />
      <BankingDocumentEntry
        kind={kind}
        mode="create"
        prefill={prefill}
        quietPostToast={returnPath !== null}
        onDone={(doc, outcome, extra) => {
          // T-4215 D3: opened from an invoice, bill or expense and now posted: go back to it, with a toast that still links the receipt.
          if (outcome === "posted" && returnPath) {
            const receiptPath = bankingDocumentPath(kind, doc.id);
            toast({
              tone: "success",
              title: t(
                kind === "payments"
                  ? "banking:toast.recordedPayment"
                  : "banking:toast.recordedReceipt",
                { number: doc.number ?? "" },
              ),
              action: {
                label: t(
                  kind === "payments"
                    ? "banking:toast.viewPayment"
                    : "banking:toast.viewReceipt",
                ),
                onClick: () => void navigate(receiptPath),
              },
            });
            void navigate(returnPath);
            return;
          }
          void navigate(bankingDocumentPath(kind, doc.id), {
            state: {
              outcome,
              changedId: doc.id,
              ...extra,
            } satisfies ArrivalState,
          });
        }}
        onCancel={() => void navigate(bankingListPath(kind))}
      />
    </PageContainer>
  );
}

function ViewDocument({ kind, id }: { kind: BankingKind; id: string }) {
  const { t } = useBankingTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [search, setSearch] = useSearchParams();
  const wide = useMediaQuery("(min-width: 1024px)");
  const arrival = (location.state as ArrivalState | null) ?? {};
  const [submittedTo, setSubmittedTo] = useState<string | null>(null);
  const documentType = bankingReviewType(kind);
  const query = useBankingDocument(kind, id);
  const doc = query.data;
  usePageCrumb(doc?.number);

  const statusQuery = useReviewStatus(documentType, id, doc !== undefined);
  // A 404 means the document is not reviewable after all: fall back to the plain actions.
  const notReviewable =
    statusQuery.error instanceof ApiError && statusQuery.error.status === 404;
  const status = statusQuery.data;
  const reviewItem = status?.item
    ? (status as ReviewStatusView & {
        item: NonNullable<ReviewStatusView["item"]>;
      })
    : null;
  const editing = search.get("edit") === "1";
  const setEditing = (on: boolean) =>
    setSearch(on ? { edit: "1" } : {}, { replace: true });

  if (query.error)
    return (
      <ApiErrorState
        error={query.error}
        onRetry={() => void query.refetch()}
        what={t("banking:view.what")}
      />
    );
  if (!doc) {
    return (
      <PageContainer aria-busy="true">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-10 w-80" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-48 w-full" />
      </PageContainer>
    );
  }

  const reload = () => {
    void query.refetch();
    void statusQuery.refetch();
  };
  const statusReady = notReviewable || status !== undefined;
  // Read-only for the author while the document is with the reviewer (`editMode` null); the server enforces it too.
  const editAllowed =
    doc.status === "draft" &&
    statusReady &&
    (status === undefined || status.capabilities.editMode !== null);
  // A draft that already has a review item is posted or submitted through the review actions only (T-1611 D6).
  const directActionsAllowed =
    status === undefined ||
    (!status.item && status.capabilities.directPostAllowed);

  if (editing && editAllowed) {
    const stopEditing = () => setEditing(false);
    return (
      <PageContainer>
        <button type="button" onClick={stopEditing} className={BACK_CLASS}>
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          {t("banking:view.backToDocument")}
        </button>
        <PageHeader
          title={editTitle(t, kind)}
          description={t("banking:entry.description.edit")}
        />
        <BankingDocumentEntry
          kind={kind}
          mode="edit"
          directActionsAllowed={directActionsAllowed}
          doc={doc}
          onDone={(_saved, outcome, extra) => {
            stopEditing();
            reload();
            toast({ tone: "success", title: t("banking:toast.saved") });
            void navigate(bankingDocumentPath(kind, id), {
              replace: true,
              state: {
                outcome,
                changedId: id,
                ...extra,
              } satisfies ArrivalState,
            });
          }}
          onCancel={stopEditing}
          onReload={reload}
        />
      </PageContainer>
    );
  }

  const shownNumber = arrival.number ?? doc.number;
  const typeLabel = enumLabel(t, "bankingDocType", doc.docType);

  return (
    <FadeIn>
      <PageContainer>
        <Link
          to={bankingListPath(kind)}
          state={{ changedId: arrival.changedId ?? id }}
          className={`${BACK_CLASS} max-md:hidden`}
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          {backLabel(t, kind)}
        </Link>

        <PageHeader
          title={`${typeLabel} · ${doc.number ?? t("banking:list.draft")}`}
          description={[doc.counterparty?.name, formatDate(doc.date)].filter(Boolean).join(" · ")}
          meta={
            <BankingStatusChip
              status={doc.status}
              review={doc.review}
              size="md"
            />
          }
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <PrintPdfMenu permission="banking.print" doc={doc} load={(options) => fetchBankingPdf(doc.id, options)} />
              {doc.cheque && kind !== "receipts" && draftOrPosted(doc) && !isUnderReview(doc.review) ? <PrintChequeAction documentId={doc.id} /> : null}
              <RecordHistoryButton entityType="banking_document" entityId={doc.id} hasReviewPanel={Boolean(reviewItem)} />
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
            </div>
          }
        />

        <BankingSummary doc={doc} />

        {arrival.outcome === "posted" &&
        doc.status === "posted" &&
        doc.number ? (
          <Alert
            tone="success"
            title={t("banking:view.postedAs", { number: doc.number })}
          />
        ) : null}
        {arrival.outcome === "posted" &&
        doc.status === "posted" &&
        doc.counterparty?.kind === "party" ? (
          <SettleRemainingNotice
            party={{ id: doc.counterparty.id, name: doc.counterparty.name }}
            allocations={doc.allocations}
          />
        ) : null}
        {arrival.outcome === "draft" ? (
          <Alert tone="success" title={t("banking:view.draftSaved")} />
        ) : null}
        {arrival.outcome === "edited" ? (
          <Alert tone="success" title={t("banking:view.edited")} />
        ) : null}
        <ReviewNotices
          submittedTo={
            reviewItem?.item.state === "submitted"
              ? (submittedTo ??
                (arrival.outcome === "submitted"
                  ? (arrival.reviewer ?? "")
                  : null))
              : null
          }
          number={shownNumber}
          submitError={arrival.submitError}
          statusFailed={Boolean(statusQuery.error) && !notReviewable}
          onRetry={() => void statusQuery.refetch()}
          needsReview={
            doc.status === "draft" &&
            Boolean(status) &&
            !status?.item &&
            Boolean(status?.capabilities.canSubmit) &&
            !status?.capabilities.directPostAllowed
          }
          withReviewer={
            Boolean(reviewItem) &&
            reviewItem?.item.state === "submitted" &&
            !status?.capabilities.canWithdraw
          }
        />
        {arrival.outcome === "posted" &&
        doc.status === "posted" &&
        arrival.warnings &&
        arrival.warnings.length > 0 ? (
          <BankingIssuesBanner warnings={arrival.warnings} />
        ) : null}
        {doc.status === "draft" || doc.status === "posted" ? (
          <BankingIssuesBanner
            blocking={doc.issues.blocking}
            warnings={doc.issues.warnings}
          />
        ) : null}
        {doc.reconciled && doc.status !== "voided" ? (
          <Alert
            tone="info"
            title={t("banking:view.reconciled.title", {
              date: formatDate(doc.reconciled.clearedOn),
            })}
            description={
              <Link
                to={reconMatchPath(
                  doc.cashBankLedger.id,
                  doc.reconciled.matchId,
                )}
                className="font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t("banking:view.reconciled.link")}
              </Link>
            }
          />
        ) : null}
        {doc.status === "voided" ? (
          <Alert
            tone="warning"
            title={t("banking:view.cancelled.title")}
            description={t("banking:view.cancelled.body", {
              reason: doc.voidReason ?? "",
            })}
          />
        ) : null}
        {doc.status === "discarded" ? (
          <Alert tone="info" title={t("banking:view.discarded")} />
        ) : null}

        <div
          className={
            wide && reviewItem
              ? "grid grid-cols-[minmax(0,1fr)_24rem] items-start gap-6"
              : "flex flex-col gap-6"
          }
        >
          <div className="min-w-0">
            <Details doc={doc} />
          </div>
          {reviewItem ? (
            <div className="flex min-w-0 flex-col gap-4">
              <BankingReviewPanel status={reviewItem} />
            </div>
          ) : null}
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

/** The review-related banners of the document page, in the review namespace's words (shared with the other document pages). */
function ReviewNotices({
  submittedTo,
  number,
  submitError,
  statusFailed,
  onRetry,
  needsReview,
  withReviewer,
}: ReviewNoticesProps) {
  const { t } = useBankingTranslation();
  return (
    <>
      {submittedTo !== null ? (
        <Alert
          tone="success"
          title={
            number
              ? t("banking:view.submittedAs", { number, reviewer: submittedTo })
              : t("review:page.submitted", { reviewer: submittedTo })
          }
        />
      ) : null}
      {submitError ? (
        <Alert
          tone="warning"
          title={t("review:page.draftNotSubmitted", { reason: submitError })}
        />
      ) : null}
      {statusFailed ? (
        <Alert
          tone="warning"
          title={t("review:page.statusError")}
          description={
            <button type="button" onClick={onRetry} className={LINK_CLASS}>
              {t("common:actions.retry")}
            </button>
          }
        />
      ) : null}
      {needsReview ? (
        <Alert tone="info" title={t("review:page.needsReview")} />
      ) : null}
      {withReviewer ? (
        <Alert tone="info" title={t("review:page.withReviewer")} />
      ) : null}
    </>
  );
}

interface ActionsProps {
  kind: BankingKind;
  doc: BankingDocumentDetail;
  status: ReviewStatusView | null;
  statusReady: boolean;
  editAllowed: boolean;
  onEdit: () => void;
  onChanged: () => void;
  onSubmitted: (reviewer: string) => void;
  onNavigate: (to: string) => void;
}

function Actions({
  kind,
  doc,
  status,
  statusReady,
  editAllowed,
  onEdit,
  onChanged,
  onSubmitted,
  onNavigate,
}: ActionsProps) {
  const { t } = useBankingTranslation();
  const [bounceOpen, setBounceOpen] = useState(false);
  const submitMutation = useSubmitForReview();
  const fetchStatus = useFetchReviewStatus();
  const reviewerName = useReviewerName();
  const documentType = bankingReviewType(kind);
  const draft = doc.status === "draft";
  const posted = doc.status === "posted";
  const legacy = status === null;
  const listAfter = `${bankingListPath(kind)}?status=draft`;
  // Under practice review the accounting firm controls a posted document: void is not offered (T-1005 / Q-REV-19 A).
  const practiceControlled = status !== null && postedChangeBlocked(status);
  // Cheque actions: the hint is for callers NOT admitted through the managing firm (the firm's own staff are not told to ask themselves).
  const sessionVia = useSessionStore((state) => state.via);
  const chequeControlled = status === null ? false : practiceControlledForCaller(status, sessionVia);

  /** Review turned out to be on: submit this draft instead of posting it. */
  async function submitInstead() {
    const current = await fetchStatus(documentType, doc.id);
    try {
      const response = await submitMutation.mutateAsync({
        documentType,
        documentId: doc.id,
        documentVersion: doc.version,
      });
      const who = reviewerName.ofStatus(current);
      const number = response.item.documentNumber;
      toast({
        tone: "success",
        title: number
          ? t("banking:toast.submittedNumbered", { number, reviewer: who })
          : t("banking:toast.submitted", { reviewer: who }),
      });
      onSubmitted(who);
      onChanged();
    } catch (error) {
      toast({
        tone: "danger",
        title: isReviewConflict(error)
          ? t("banking:toast.stale")
          : translateApiError(error),
      });
      onChanged();
      throw error;
    }
  }

  if (!statusReady) return null;
  const discardable = draft && doc.number === null && (legacy || !status.item);
  const chequeOpen =
    posted &&
    doc.cheque &&
    (doc.cheque.registerStatus === "pending" ||
      doc.cheque.registerStatus === "presented");
  // T-4215 D1: Bounce changes a posted entry, so it is hidden when the accountant controls posted changes; the hint says why.
  const canBounce = chequeOpen && !chequeControlled;
  return (
    <>
      {draft && editAllowed ? (
        <Can permission="banking.edit">
          <Button type="button" variant="outline" onClick={onEdit}>
            <Pencil aria-hidden="true" className="h-4 w-4" />
            {t("banking:actions.edit")}
          </Button>
        </Can>
      ) : null}
      {/* Secondary and destructive actions live behind "More"; the page's one next action stays visible, last. */}
      <MoreActions label={t("banking:actions.more")}>
        {posted && !practiceControlled && doc.counterparty?.kind === "party" ? (
          <ReallocateBankingAction
            kind={kind}
            document={doc}
            onReallocated={onChanged}
            onStale={onChanged}
          />
        ) : null}
        {chequeOpen && chequeControlled ? (
          <p className="px-2 py-1 text-xs text-text-muted">
            {t("banking:cheques.practiceHint")}
          </p>
        ) : null}
        {canBounce && doc.cheque ? (
          <Can permission="banking.approve">
            <div className="contents" data-tone="danger">
              <Button
                type="button"
                variant="outline"
                onClick={() => setBounceOpen(true)}
              >
                {t("banking:view.bounceAction")}
              </Button>
            </div>
          </Can>
        ) : null}
        {/* Only an unnumbered draft with no review item can be discarded here; a numbered one is abandoned through review. */}
        {discardable ? (
          <div className="contents" data-tone="danger">
            <DiscardBankingAction
              kind={kind}
              document={doc}
              onDiscarded={() => onNavigate(listAfter)}
              onStale={onChanged}
            />
          </div>
        ) : null}
        {posted && !practiceControlled ? (
          <div className="contents" data-tone="danger">
            <VoidBankingAction
              kind={kind}
              document={doc}
              onVoided={onChanged}
              onStale={onChanged}
            />
          </div>
        ) : null}
      </MoreActions>
      {canBounce && doc.cheque ? (
        <Can permission="banking.approve">
          <BounceChequeDialog
            open={bounceOpen}
            onOpenChange={setBounceOpen}
            cheque={{
              documentId: doc.id,
              version: doc.version,
              chequeNumber: doc.cheque.number,
              isContra: doc.docType === "contra",
              documentDate: doc.date,
            }}
            onBounced={onChanged}
          />
        </Can>
      ) : null}
      {draft && !legacy ? (
        <ReviewActions
          status={status}
          documentType={documentType}
          documentId={doc.id}
          documentVersion={doc.version}
          onChanged={onChanged}
          onSubmitted={onSubmitted}
          onDiscarded={() => onNavigate(listAfter)}
        />
      ) : null}
      {draft &&
      (legacy || (!status.item && status.capabilities.directPostAllowed)) ? (
        <PostBankingAction
          kind={kind}
          document={doc}
          onPosted={onChanged}
          onStale={onChanged}
          onSubmitInstead={legacy ? undefined : submitInstead}
        />
      ) : null}
    </>
  );
}

/** A settled document's number: a link when the viewer may open that module's document, plain text otherwise (fail closed). */
function TargetLink({
  targetType,
  targetId,
  number,
}: {
  targetType: "sales_invoice" | "purchase_bill" | "expense";
  targetId: string;
  number: string;
}) {
  const canSales = usePermission("sales.view");
  const canPurchase = usePermission("purchase.view");
  const canExpenses = usePermission("expenses.view");
  const to =
    targetType === "sales_invoice" && canSales
      ? `/sales/invoices/${targetId}`
      : targetType === "purchase_bill" && canPurchase
        ? `/purchase/bills/${targetId}`
        : targetType === "expense" && canExpenses
          ? `/expenses/${targetId}`
          : null;
  return to ? (
    <Link to={to} className={LINK_CLASS}>
      {number}
    </Link>
  ) : (
    <span className="font-medium">{number}</span>
  );
}

/** The header card: party and account, mode and reference, date and the amount in `2xl` tabular figures (T-4010 D3). */
function BankingSummary({ doc }: { doc: BankingDocumentDetail }) {
  const { t } = useBankingTranslation();
  const isReceipt = doc.docType === "receipt";
  const isContra = doc.docType === "contra";
  const hasOnAccount = isPositiveMoney(doc.onAccountAmount);
  const dash = "—";
  return (
    <BankingSummaryCard
      partyLabel={
        isContra
          ? t("banking:contra.from")
          : isReceipt
            ? t("banking:view.field.from")
            : t("banking:view.field.to")
      }
      partyName={
        isContra ? doc.cashBankLedger.name : (doc.counterparty?.name ?? dash)
      }
      amountLabel={
        isContra
          ? t("banking:view.summary.amountTransferred")
          : isReceipt
            ? t("banking:view.summary.amountReceived")
            : t("banking:view.summary.amountPaid")
      }
      amount={formatMoney(doc.amount)}
      facts={[
        {
          label: t("banking:view.field.number"),
          value: (
            <BankingNumber
              number={doc.number}
              underReview={isUnderReview(doc.review)}
            />
          ),
        },
        {
          label: t("banking:view.field.date"),
          value: <span className="tabular-nums">{formatDate(doc.date)}</span>,
        },
        ...(isContra
          ? [
              {
                label: t("banking:contra.to"),
                value: doc.contraTo?.name ?? dash,
              },
            ]
          : [
              {
                label: isReceipt
                  ? t("banking:view.field.receivedInto")
                  : t("banking:view.field.paidFrom"),
                value: doc.cashBankLedger.name,
              },
            ]),
        {
          label: t("banking:view.field.mode"),
          value: (
            <span className="flex flex-wrap items-center gap-2">
              <InstrumentChip value={doc.instrument} />
              {doc.instrumentReference ? (
                <span className="tabular-nums text-text-muted">
                  {doc.instrumentReference}
                </span>
              ) : null}
            </span>
          ),
        },
      ]}
      note={
        doc.counterparty?.kind === "party" ? (
          <>
            {isReceipt && hasOnAccount && doc.advanceFlag ? (
              <AdvanceBadge />
            ) : null}
            {hasOnAccount ? (
              <span className="text-sm tabular-nums text-text-muted">
                {t("banking:view.field.onAccount")}{" "}
                <span className="font-medium text-text">
                  {formatMoney(doc.onAccountAmount)}
                </span>
              </span>
            ) : null}
          </>
        ) : undefined
      }
    />
  );
}

function Details({ doc }: { doc: BankingDocumentDetail }) {
  const { t } = useBankingTranslation();
  const dash = "—";
  const isReceipt = doc.docType === "receipt";
  const isContra = doc.docType === "contra";
  const hasAllocationList = doc.counterparty?.kind === "party";
  return (
    <div className="flex flex-col gap-6">
      <SectionCard title={t("banking:view.detailsTitle")}>
        <DescriptionList
          items={[
            ...(isContra
              ? []
              : [
                  {
                    label: t("banking:view.field.allocated"),
                    value: (
                      <span className="tabular-nums">
                        {formatMoney(doc.allocatedTotal)}
                      </span>
                    ),
                  },
                ]),
            ...(doc.reference
              ? [
                  {
                    label: t("banking:view.field.reference"),
                    value: doc.reference,
                  },
                ]
              : []),
            ...(doc.narration
              ? [
                  {
                    label: t("banking:view.field.narration"),
                    value: (
                      <span className="whitespace-pre-line">
                        {doc.narration}
                      </span>
                    ),
                  },
                ]
              : []),
            {
              label: t("banking:view.field.createdBy"),
              value: doc.createdBy.name,
            },
            {
              label: t("banking:view.field.postedAt"),
              value: doc.postedAt ? (
                <span className="tabular-nums">
                  {formatDateTime(doc.postedAt)}
                </span>
              ) : (
                dash
              ),
            },
          ]}
        />
        <VoucherLink doc={doc} />
      </SectionCard>

      {doc.cheque ? (
        <SectionCard
          aria-label={t("banking:view.cheque.title")}
          title={t("banking:view.cheque.title")}
          actions={<ChequeStatusChip status={doc.cheque.registerStatus} />}
        >
          <DescriptionList
            items={[
              {
                label: t("banking:view.cheque.number"),
                value: (
                  <span className="tabular-nums">{doc.cheque.number}</span>
                ),
              },
              {
                label: t("banking:view.cheque.date"),
                value: (
                  <span className="tabular-nums">
                    {formatDate(doc.cheque.date)}
                  </span>
                ),
              },
              {
                label: t("banking:view.cheque.bank"),
                value: doc.cheque.bank ?? dash,
              },
              {
                label: t("banking:view.cheque.status"),
                value: enumLabel(
                  t,
                  "chequeRegisterStatus",
                  doc.cheque.registerStatus,
                ),
              },
            ]}
          />
        </SectionCard>
      ) : null}

      {doc.bounce ? (
        <section aria-label={t("banking:view.bounce.title")}>
          <Alert
            tone="danger"
            title={t("banking:view.bounce.title")}
            description={
              <span className="flex flex-col gap-0.5">
                <span>
                  {t("banking:view.bounce.on", {
                    date: formatDate(doc.bounce.on),
                  })}
                </span>
                <span>
                  {t("banking:view.bounce.reason", {
                    reason: doc.bounce.reason,
                  })}
                </span>
                {doc.bounce.charges ? (
                  <span>
                    {t("banking:view.bounce.charges", {
                      amount: formatMoney(doc.bounce.charges),
                    })}
                  </span>
                ) : null}
                <Can permission="accounting.view">
                  <span>
                    {t("banking:view.bounce.voucher")}{" "}
                    <Link
                      to={`/accounting/vouchers/${doc.bounce.voucher.id}`}
                      className={LINK_CLASS}
                    >
                      {doc.bounce.voucher.number}
                    </Link>
                  </span>
                </Can>
              </span>
            }
          />
        </section>
      ) : null}

      {hasAllocationList ? (
        <SectionCard
          title={
            isReceipt
              ? t("banking:view.allocations.titleReceipt")
              : t("banking:view.allocations.titlePayment")
          }
          description={t("banking:view.allocations.description")}
          bodyClassName="p-0"
        >
          <div className="overflow-x-auto">
            <table className={`${TABLE} min-w-[40rem]`}>
              <caption className="sr-only">
                {t("banking:view.allocations.caption")}
              </caption>
              <thead className="bg-header text-xs font-semibold text-header-foreground">
                <tr>
                  <th scope="col" className="px-4 py-2 text-left font-medium">
                    {t("banking:allocation.col.document")}
                  </th>
                  <th scope="col" className="px-4 py-2 text-left font-medium">
                    {t("banking:allocation.col.date")}
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    {t("banking:view.allocations.amount")}
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    {t("banking:view.allocations.currentBalance")}
                  </th>
                  <th scope="col" className="px-4 py-2 text-left font-medium">
                    {t("banking:view.allocations.status")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {doc.allocations.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-3 text-text-muted">
                      {t("banking:view.allocations.none")}
                    </td>
                  </tr>
                ) : null}
                {doc.allocations.map((a) => (
                  <tr
                    key={a.id}
                    className="border-t border-border align-top hover:bg-surface-muted"
                  >
                    <td className="whitespace-nowrap px-4 py-2 tabular-nums">
                      <TargetLink
                        targetType={a.targetType}
                        targetId={a.targetId}
                        number={a.number}
                      />
                      {a.effect === "refund" ? (
                        <StatusChip tone="warning" dot={false} className="ml-2">
                          {enumLabel(t, "bankingAllocationEffect", "refund")}
                        </StatusChip>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2 tabular-nums">
                      {formatDate(a.date)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2 text-right font-medium tabular-nums">
                      {formatMoney(a.amount)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2 text-right tabular-nums">
                      {formatMoney(a.currentBalance)}
                    </td>
                    <td className="px-4 py-2">
                      <SettlementStatusChip status={a.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
              {doc.allocations.length > 0 ? (
                <tfoot>
                  <tr className="border-t border-border-strong font-semibold">
                    <td className="px-4 py-2" colSpan={2}>
                      {t("banking:view.field.allocated")}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      {formatMoney(doc.allocatedTotal)}
                    </td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              ) : null}
            </table>
          </div>
        </SectionCard>
      ) : null}

      {doc.releasedAllocations.length > 0 ? (
        <details className="overflow-hidden rounded-lg border border-border bg-surface shadow-card">
          <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-text hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {t("banking:view.history.title", {
              count: doc.releasedAllocations.length,
            })}
          </summary>
          <div className="overflow-x-auto border-t border-border">
            <table className={`${TABLE} min-w-[36rem]`}>
              <caption className="sr-only">
                {t("banking:view.history.caption")}
              </caption>
              <thead className="bg-header text-xs font-semibold text-header-foreground">
                <tr>
                  <th scope="col" className="px-4 py-2 text-left font-medium">
                    {t("banking:allocation.col.document")}
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    {t("banking:view.allocations.amount")}
                  </th>
                  <th scope="col" className="px-4 py-2 text-left font-medium">
                    {t("banking:view.history.releasedOn")}
                  </th>
                  <th scope="col" className="px-4 py-2 text-left font-medium">
                    {t("banking:view.history.reason")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {doc.releasedAllocations.map((a) => (
                  <tr
                    key={a.id}
                    className="border-t border-border hover:bg-surface-muted"
                  >
                    <td className="whitespace-nowrap px-4 py-2 tabular-nums">
                      <TargetLink
                        targetType={a.targetType}
                        targetId={a.targetId}
                        number={a.number}
                      />
                    </td>
                    <td className="whitespace-nowrap px-4 py-2 text-right tabular-nums">
                      {formatMoney(a.amount)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2 tabular-nums">
                      {formatDateTime(a.releasedAt)}
                    </td>
                    <td className="px-4 py-2">
                      {t(`banking:view.history.reasonValue.${a.releaseReason}`)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      ) : null}
    </div>
  );
}

/** The voucher the document posted, for holders of `accounting.view`. */
function VoucherLink({ doc }: { doc: BankingDocumentDetail }) {
  const { t } = useBankingTranslation();
  if (!doc.voucher) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-1 border-t border-border pt-3 text-sm">
      <Can permission="accounting.view">
        <span className="text-text-muted">
          {enumLabel(t, "voucherType", doc.voucher.type as never)}{" "}
          {t("banking:view.links.voucher")}{" "}
          <Link
            to={`/accounting/vouchers/${doc.voucher.id}`}
            className={LINK_CLASS}
          >
            {doc.voucher.number}
          </Link>
        </span>
      </Can>
    </div>
  );
}
