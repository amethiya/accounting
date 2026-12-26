import type {
  BankingDocumentDetail,
  BankingInstrument,
  BankingIssue,
} from "@books/shared";
import { Keyboard } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";

import { BankingEntryShortcutSheet } from "./BankingEntryShortcutSheet.js";
import { ContraEntry } from "./ContraEntry.js";
import {
  AdvanceBadge,
  AllocationGrid,
  BankingCounterpartyCombobox,
  BankingIssuesBanner,
  allocatedTotal,
  allocationKey,
  bankingReviewType,
  bankingServerFormErrors,
  draftFromDocument,
  filledAllocationKeys,
  instrumentsFor,
  isPostDated,
  liveAmount,
  oldestFirst,
  onAccountOf,
  useBankingDefaults,
  useInvalidateBanking,
  useOpenItems,
  validateBanking,
} from "../../../entities/banking-document/index.js";
import type {
  AllocationAmounts,
  BankingCounterpartyValue,
  BankingDraft,
  FormErrors,
} from "../../../entities/banking-document/index.js";
import { UnmatchedNotice } from "../../../entities/banking-on-account/index.js";
import {
  askedFor,
  narrationProps,
  useEntryRules,
  usePrintAfterSave,
} from "../../../entities/company-settings/index.js";
import {
  useFetchReviewStatus,
  useReviewerName,
} from "../../../entities/review-item/index.js";
import {
  PostBankingDialog,
  usePostBankingDocument,
} from "../../../features/post-banking-document/index.js";
import {
  SubmitForReviewDialog,
  useSubmitForReview,
} from "../../../features/submit-for-review/index.js";
import { PartyForm } from "../../../features/upsert-party/index.js";
import {
  createBankingDocument,
  updateBankingDocument,
} from "../../../shared/api/banking.js";
import type { BankingKind, BankingWrite } from "../../../shared/api/banking.js";
import { ApiError } from "../../../shared/api/client.js";
import { fetchBankingPdf } from "../../../shared/api/printing.js";
import { useKeyboardShortcuts } from "../../../shared/hooks/useKeyboardShortcuts.js";
import { usePermission } from "../../../shared/hooks/usePermission.js";
import {
  enumLabel,
  translateApiError,
  useBankingTranslation,
  useFieldErrorText,
} from "../../../shared/i18n/index.js";
import { formatDate, todayIso } from "../../../shared/lib/dates.js";
import { attemptKeys } from "../../../shared/lib/idempotency.js";
import {
  absMoney,
  formatMoney,
  isPositiveMoney,
} from "../../../shared/lib/money.js";
import {
  Alert,
  Button,
  DecimalField,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DisabledReason,
  FormActions,
  Input,
  SectionCard,
  SegmentedControl,
  Select,
  Skeleton,
  Textarea,
  toast, SaveTip } from "../../../shared/ui/index.js";
import { withLeaveGuard } from "../../../shared/ui/leaveGuard.js";

export type BankingEntryOutcome = "draft" | "edited" | "posted" | "submitted";

export interface BankingEntryExtra {
  warnings?: BankingIssue[] | undefined;
  reviewer?: string | undefined;
  number?: string | null | undefined;
  submitError?: string | undefined;
}

export interface BankingEntryPrefill {
  partyId: string;
  /** `<targetType>:<targetId>` of the document to settle. */
  allocate: string | null;
}

export interface BankingDocumentEntryProps {
  kind: BankingKind;
  /**
   * `create` / `edit`: the author's form with Save draft, Save & submit and Save & post as the permissions allow.
   * `reviewer`: the review screen's "Correct before approving": Save only, against the client's company.
   */
  mode: "create" | "edit" | "reviewer";
  /** The client the document belongs to (reviewer mode only). Never typed in: it comes from the review item. */
  companyId?: string | undefined;
  /** False when the document already has a review item or direct posting is not allowed: Save draft only. Defaults to true. */
  directActionsAllowed?: boolean | undefined;
  doc?: BankingDocumentDetail | undefined;
  onDone: (
    doc: BankingDocumentDetail,
    outcome: BankingEntryOutcome,
    extra?: BankingEntryExtra,
  ) => void;
  onCancel: () => void;
  /**
   * New documents only (T-1612 D3): start from a party and one open document, as "Record receipt/payment" on an invoice, bill or
   * expense asks. The party is selected and the document's full open amount allocated once its open items arrive.
   */
  prefill?: BankingEntryPrefill | undefined;
  /** True when the page shows its own "recorded" toast after posting (T-4215 D3), so the form stays quiet. */
  quietPostToast?: boolean | undefined;
  /** After a version conflict: the page reloads the document and rebuilds the form. */
  onReload?: (() => void) | undefined;
}

const LINK_CLASS =
  "rounded-sm text-xs font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * Keyboard-first receipt and payment entry (T-1611 D4, D5, D6). Header: date, the cash or bank account (default per direction), the
 * party or ledger, the amount and the payment mode (cheque details, or a UTR / UPI reference). A party shows its open items oldest
 * first in the allocation grid; "Allocate oldest first" spreads the amount, and what is left reads "On account" (a receipt from a
 * party carries the advance badge: recorded without GST). A post-dated cheque disables Post, never Save. Actions follow the
 * permissions and the review state. Ctrl/Cmd+Enter saves the draft; `?` opens the key list.
 */
function BankingDocumentEntryForm(props: BankingDocumentEntryProps) {
  // A contra has its own short form (T-1613 D2); receipts and payments keep the allocation form below.
  return props.kind === "contras" ? (
    <ContraEntry {...props} />
  ) : (
    <ReceiptPaymentEntry {...props} />
  );
}

function ReceiptPaymentEntry({
  kind,
  mode,
  companyId,
  doc,
  directActionsAllowed = true,
  prefill,
  quietPostToast = false,
  onDone,
  onCancel,
  onReload,
}: BankingDocumentEntryProps) {
  const reviewer = mode === "reviewer";
  const isReceipt = kind === "receipts";
  const rules = useEntryRules(isReceipt ? "receipt" : "payment", !reviewer);
  const printAfterSave = usePrintAfterSave(isReceipt ? "receipt" : "payment", "banking.print", !reviewer);
  const { t } = useBankingTranslation();
  const fieldError = useFieldErrorText();
  const baseId = useId();
  const canCreate = usePermission("banking.create");
  const canEdit = usePermission("banking.edit");
  const canApprove = usePermission("banking.approve");
  const canAddParty = usePermission("masters.create");
  const editing = mode === "edit" || reviewer;
  const draftAllowed = reviewer
    ? true
    : mode === "create"
      ? canCreate
      : canEdit;
  const postAllowedBase =
    !reviewer && draftAllowed && directActionsAllowed && canApprove;
  const submitAllowed =
    !reviewer && draftAllowed && directActionsAllowed && canCreate;

  const defaultsQuery = useBankingDefaults(companyId);
  const defaults = defaultsQuery.data;

  // ------------------------------------------------------------------ form state
  const [draft, setDraft] = useState<BankingDraft>(() =>
    doc
      ? draftFromDocument(doc)
      : {
          date: todayIso(),
          cashBankLedgerId: "",
          counterparty: prefill
            ? {
                kind: "party",
                id: prefill.partyId,
                name: "",
                gstin: null,
                type: null,
              }
            : null,
          amount: "",
          instrument: "bank_transfer",
          chequeNumber: "",
          chequeDate: todayIso(),
          chequeBank: "",
          instrumentReference: "",
          reference: "",
          narration: "",
          allocations: {},
        },
  );
  const patch = (next: Partial<BankingDraft>) =>
    setDraft((prev) => ({ ...prev, ...next }));
  const [chequeDateTouched, setChequeDateTouched] = useState(
    Boolean(doc?.cheque),
  );
  const [errors, setErrors] = useState<FormErrors>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [newPartyOpen, setNewPartyOpen] = useState(false);
  const version = useRef(doc?.version ?? 0);
  const [keys] = useState(attemptKeys);
  const clearError = (...keys: string[]) =>
    setErrors((prev) =>
      Object.fromEntries(
        Object.entries(prev).filter(([k]) => !keys.includes(k)),
      ),
    );

  const ledgers = useMemo(() => defaults?.cashBankLedgers ?? [], [defaults]);
  const ledger = ledgers.find((l) => l.id === draft.cashBankLedgerId) ?? null;
  const ledgerKind = ledger?.kind ?? null;

  // The company's default account arrives after first render: fill it unless the user (or a saved document) has decided.
  useEffect(() => {
    if (!defaults || doc) return;
    const fallback = isReceipt
      ? defaults.defaultReceiptLedger
      : defaults.defaultPaymentLedger;
    setDraft((prev) => {
      if (prev.cashBankLedgerId || !fallback) return prev;
      const kindOf =
        defaults.cashBankLedgers.find((l) => l.id === fallback.id)?.kind ??
        null;
      return {
        ...prev,
        cashBankLedgerId: fallback.id,
        instrument: instrumentsFor(kindOf).includes(prev.instrument)
          ? prev.instrument
          : (instrumentsFor(kindOf)[0] ?? prev.instrument),
      };
    });
  }, [defaults, doc, isReceipt]);

  // A cash account allows Cash only; a bank account never Cash (T-1611 D4).
  const allowedInstruments = instrumentsFor(ledgerKind);
  useEffect(() => {
    if (!ledgerKind) return;
    const allowed = instrumentsFor(ledgerKind);
    setDraft((prev) =>
      allowed.includes(prev.instrument)
        ? prev
        : { ...prev, instrument: allowed[0] ?? "other" },
    );
  }, [ledgerKind]);

  // The cheque date follows the document date until the user sets it.
  useEffect(() => {
    if (!chequeDateTouched && draft.instrument === "cheque")
      setDraft((prev) =>
        prev.chequeDate === prev.date
          ? prev
          : { ...prev, chequeDate: prev.date },
      );
  }, [chequeDateTouched, draft.date, draft.instrument]);

  // ------------------------------------------------------------------ open items and allocation
  const partyId =
    draft.counterparty?.kind === "party" ? draft.counterparty.id : null;
  const openItemsQuery = useOpenItems(
    partyId,
    isReceipt ? "receipt" : "payment",
    doc?.id,
    companyId,
  );
  const openItems = useMemo(
    () => openItemsQuery.data?.items ?? [],
    [openItemsQuery.data],
  );
  // Money already on this party's ledger from outside Banking, offered for matching on the On account page (T-4213 D5).
  const canOpenOnAccount = usePermission("banking.view");
  const outside = openItemsQuery.data?.unallocatedFromOtherSources;
  const matchableOutside =
    outside !== undefined && (isReceipt ? outside.startsWith("-") : isPositiveMoney(outside))
      ? outside
      : undefined;
  // Prefill from "Record receipt/payment": name the party and allocate the document's whole open amount, once.
  const prefillDone = useRef(false);
  useEffect(() => {
    if (!prefill || doc || prefillDone.current || !openItemsQuery.data) return;
    prefillDone.current = true;
    const data = openItemsQuery.data;
    const item = prefill.allocate
      ? data.items.find(
          (i) => allocationKey(i.targetType, i.targetId) === prefill.allocate,
        )
      : undefined;
    setDraft((prev) => ({
      ...prev,
      counterparty:
        prev.counterparty?.kind === "party" &&
        prev.counterparty.id === data.party.id
          ? {
              ...prev.counterparty,
              name: data.party.name,
              type: data.party.type,
              gstin: data.party.gstin,
            }
          : prev.counterparty,
      ...(item
        ? {
            amount: absMoney(item.balance),
            allocations: {
              [allocationKey(item.targetType, item.targetId)]: absMoney(
                item.balance,
              ),
            },
          }
        : {}),
    }));
  }, [prefill, doc, openItemsQuery.data]);
  const allocated = allocatedTotal(draft.allocations);
  const onAccount = onAccountOf(draft.amount, draft.allocations);
  const hasOnAccount = isPositiveMoney(onAccount);
  // A post-dated cheque can be saved or submitted, never posted yet (T-1611 D5, Q-BNK-05 A).
  const postDated = isPostDated(draft.instrument, draft.chequeDate, draft.date);
  const postAllowed = postAllowedBase && !postDated;

  const pickCounterparty = (next: BankingCounterpartyValue | null) => {
    setDraft((prev) => ({
      ...prev,
      counterparty: next,
      allocations:
        prev.counterparty?.kind === next?.kind &&
        prev.counterparty?.id === next?.id
          ? prev.allocations
          : {},
    }));
    clearError("counterparty", "allocations");
  };
  const allocateOldest = () => {
    patch({ allocations: oldestFirst(draft.amount, openItems) });
    setErrors((prev) =>
      Object.fromEntries(
        Object.entries(prev).filter(([k]) => !k.startsWith("alloc")),
      ),
    );
  };

  // ------------------------------------------------------------------ save
  const invalidate = useInvalidateBanking(companyId);
  const post = usePostBankingDocument();
  const submitMutation = useSubmitForReview();
  const fetchStatus = useFetchReviewStatus();
  const reviewerName = useReviewerName();
  const [postTarget, setPostTarget] = useState<BankingWrite | null>(null);
  const [submitTarget, setSubmitTarget] = useState<{
    saved: BankingWrite;
    reviewer: string;
  } | null>(null);
  const dialogFinished = useRef(false);
  const reviewType = bankingReviewType(kind);

  function showServerError(error: unknown) {
    if (error instanceof ApiError) {
      const mapped = bankingServerFormErrors(
        error.fieldIssues,
        error.reason,
        error.params,
        filledAllocationKeys(draft.allocations, openItems),
      );
      if (Object.keys(mapped).length > 0)
        setErrors((prev) => ({ ...prev, ...mapped }));
      if (
        error.status === 409 &&
        (error.reason === "BANKING_VERSION_CONFLICT" ||
          error.reason === "REVIEW_DOCUMENT_LOCKED")
      )
        setStale(true);
    }
    setBanner(translateApiError(error));
  }

  async function save(): Promise<BankingWrite | null> {
    setBanner(null);
    setStale(false);
    const built = validateBanking(draft, { ledgerKind, openItems });
    setErrors(built.errors);
    if (!built.body || Object.keys(built.errors).length > 0) {
      setBanner(t("banking:entry.fixErrors"));
      return null;
    }
    setBusy(true);
    try {
      const saved =
        !editing || !doc
          ? await createBankingDocument(kind, built.body, keys.keyFor(built.body))
          : await updateBankingDocument(
              kind,
              doc.id,
              built.body,
              version.current,
              companyId,
            );
      version.current = saved.document.version;
      keys.saved();
      void invalidate();
      return saved;
    } catch (error) {
      showServerError(error);
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function saveDraft() {
    if (!draftAllowed || busy) return;
    const saved = await save();
    if (saved)
      onDone(saved.document, reviewer || editing ? "edited" : "draft", {
        warnings: saved.warnings,
      });
  }

  /** Saves the draft, then the post confirmation shows the server's warnings and the voucher lines for exactly what was saved. */
  async function saveAndPost() {
    if (!postAllowed || busy) return;
    const saved = await save();
    if (!saved) return;
    dialogFinished.current = false;
    setPostTarget(saved);
  }

  async function confirmPost() {
    if (!postTarget) return;
    const result = await post.mutateAsync({
      kind,
      id: postTarget.document.id,
      expectedVersion: postTarget.document.version,
    });
    dialogFinished.current = true;
    if (!quietPostToast)
      toast({
        tone: "success",
        title: t("banking:toast.posted", {
          number: result.document.number ?? "",
        }),
      });
    printAfterSave(() => fetchBankingPdf(result.document.id));
    onDone(result.document, "posted", { warnings: result.warnings });
  }

  async function submitSaved(saved: BankingWrite, who: string) {
    dialogFinished.current = true;
    try {
      const response = await submitMutation.mutateAsync({
        documentType: reviewType,
        documentId: saved.document.id,
        documentVersion: saved.document.version,
      });
      const number = response.item.documentNumber ?? saved.document.number;
      toast({
        tone: "success",
        title: number
          ? t("banking:toast.submittedNumbered", { number, reviewer: who })
          : t("banking:toast.submitted", { reviewer: who }),
      });
      onDone(saved.document, "submitted", { reviewer: who, number });
    } catch (error) {
      // The draft stays; the document page shows it with the reason and the Submit button.
      onDone(saved.document, "draft", {
        warnings: saved.warnings,
        submitError: translateApiError(error),
      });
    }
  }

  /** Review turned out to be on when posting: submit the saved draft instead. */
  async function submitInstead() {
    if (!postTarget) return;
    const status = await fetchStatus(reviewType, postTarget.document.id);
    await submitSaved(postTarget, reviewerName.ofStatus(status));
  }

  async function saveAndSubmit() {
    if (!submitAllowed || busy) return;
    const saved = await save();
    if (!saved) return;
    try {
      const status = await fetchStatus(reviewType, saved.document.id);
      if (!status.capabilities.canSubmit) {
        onDone(saved.document, "draft", { warnings: saved.warnings });
        return;
      }
      dialogFinished.current = false;
      setSubmitTarget({ saved, reviewer: reviewerName.ofStatus(status) });
    } catch (error) {
      onDone(saved.document, "draft", {
        warnings: saved.warnings,
        submitError: translateApiError(error),
      });
    }
  }

  // ------------------------------------------------------------------ keyboard
  function onFormKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void saveDraft();
    }
  }
  useKeyboardShortcuts({ "?": () => setHelpOpen(true) });

  // ------------------------------------------------------------------ view helpers
  const disabled = busy || !draftAllowed;
  const ledgerOptions = useMemo(() => {
    const sorted = [...ledgers].sort((a, b) =>
      a.kind === b.kind
        ? a.name.localeCompare(b.name)
        : a.kind === "cash"
          ? -1
          : 1,
    );
    const options = sorted.map((l) => ({
      value: l.id,
      label: `${l.name} · ${t(`banking:entry.ledgerKind.${l.kind}`)}`,
    }));
    if (doc && !options.some((o) => o.value === doc.cashBankLedger.id))
      options.push({
        value: doc.cashBankLedger.id,
        label: doc.cashBankLedger.name,
      });
    return options;
  }, [ledgers, doc, t]);
  const instrumentOptions = allowedInstruments.map((v) => ({
    value: v,
    label: enumLabel(t, "bankingInstrument", v),
  }));
  const isParty = draft.counterparty?.kind === "party";
  const isCheque = draft.instrument === "cheque";
  const showReference = draft.instrument !== "cash" && !isCheque;

  const form = (
    <div className="flex min-w-0 flex-col gap-4">
      {banner ? (
        <Alert
          tone="danger"
          title={banner}
          description={
            stale && onReload ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onReload}
              >
                {t("banking:entry.reload")}
              </Button>
            ) : undefined
          }
        />
      ) : null}
      {defaultsQuery.error ? (
        <Alert tone="danger" title={translateApiError(defaultsQuery.error)} />
      ) : null}
      {doc ? (
        <BankingIssuesBanner
          blocking={doc.issues.blocking}
          warnings={doc.issues.warnings}
        />
      ) : null}

      <SectionCard
        title={t("banking:entry.section.party")}
        description={t("banking:entry.section.partyHelp")}
      >
        <div className="grid gap-x-4 gap-y-4 md:grid-cols-2">
          <Field
            label={t("banking:entry.date")}
            error={fieldError(errors["date"])}
            id={`${baseId}-date`}
          >
            <Input
              id={`${baseId}-date`}
              type="date"
              value={draft.date}
              disabled={disabled}
              onChange={(e) => (
                patch({ date: e.target.value }),
                clearError("date", "cheque.date")
              )}
              aria-invalid={Boolean(errors["date"])}
            />
          </Field>
          <Field
            label={
              isReceipt
                ? t("banking:entry.receivedInto")
                : t("banking:entry.paidFrom")
            }
            error={fieldError(errors["cashBankLedgerId"])}
            id={`${baseId}-ledger`}
          >
            {defaultsQuery.isLoading ? (
              <Skeleton className="h-9 w-full" />
            ) : (
              <Select
                id={`${baseId}-ledger`}
                options={ledgerOptions}
                value={draft.cashBankLedgerId}
                placeholder={t("banking:entry.pickLedger")}
                disabled={disabled}
                onValueChange={(v) => (
                  patch({ cashBankLedgerId: v }),
                  clearError("cashBankLedgerId", "instrument")
                )}
                aria-invalid={Boolean(errors["cashBankLedgerId"])}
              />
            )}
          </Field>
          <div className="md:col-span-2">
            <Field
              label={
                isReceipt ? t("banking:entry.from") : t("banking:entry.to")
              }
              error={fieldError(errors["counterparty"])}
              id={`${baseId}-party`}
            >
              <BankingCounterpartyCombobox
                id={`${baseId}-party`}
                value={draft.counterparty}
                onChange={pickCounterparty}
                includeLedgers={!isReceipt}
                {...(companyId ? { companyId } : {})}
                autoSelect
                clearable
                disabled={disabled}
                placeholder={
                  isReceipt
                    ? t("banking:entry.fromPlaceholder")
                    : t("banking:entry.toPlaceholder")
                }
                aria-invalid={Boolean(errors["counterparty"])}
              />
              {draft.counterparty?.kind === "party" &&
              draft.counterparty.type !== null ? (
                <span className="text-xs text-text-muted">
                  {draft.counterparty.gstin ??
                    t("banking:counterparty.unregistered")}
                </span>
              ) : draft.counterparty?.kind === "ledger" ? (
                <span className="text-xs text-text-muted">
                  {t("banking:entry.ledgerNoAllocations")}
                </span>
              ) : null}
              {canAddParty && !reviewer ? (
                <button
                  type="button"
                  onClick={() => setNewPartyOpen(true)}
                  className={`self-start ${LINK_CLASS}`}
                >
                  {t("banking:entry.newParty")}
                </button>
              ) : null}
            </Field>
          </div>
        </div>
      </SectionCard>

      <SectionCard
        title={t("banking:entry.section.amount")}
        description={t("banking:entry.section.amountHelp")}
      >
        <div className="grid gap-x-4 gap-y-4 md:grid-cols-2">
          <Field
            label={t("banking:entry.amount")}
            error={fieldError(errors["amount"])}
            id={`${baseId}-amount`}
          >
            <DecimalField
              id={`${baseId}-amount`}
              value={draft.amount}
              onChange={(amount) => (
                patch({ amount }),
                clearError("amount", "allocations")
              )}
              maxDp={2}
              padTo={2}
              prefix="₹"
              preview={() => null}
              disabled={disabled}
              aria-invalid={Boolean(errors["amount"])}
              className="text-right"
            />
          </Field>
          <div className="flex flex-col gap-1 md:col-span-2">
            <span className="text-sm font-medium text-text">
              {t("banking:entry.mode")}
            </span>
            <SegmentedControl
              aria-label={t("banking:entry.mode")}
              value={draft.instrument}
              onValueChange={(v) => (
                patch({ instrument: v as BankingInstrument }),
                clearError("instrument", "cheque.number", "cheque.date")
              )}
              options={instrumentOptions}
            />
            {errors["instrument"] ? (
              <span className="text-xs text-danger">
                {fieldError(errors["instrument"])}
              </span>
            ) : null}
          </div>
          {isCheque ? (
            <>
              <Field
                label={t("banking:entry.chequeNumber")}
                error={fieldError(errors["cheque.number"])}
                id={`${baseId}-chqno`}
              >
                <Input
                  id={`${baseId}-chqno`}
                  value={draft.chequeNumber}
                  inputMode="numeric"
                  maxLength={10}
                  autoComplete="off"
                  disabled={disabled}
                  onChange={(e) => (
                    patch({ chequeNumber: e.target.value.replace(/\D/g, "") }),
                    clearError("cheque.number")
                  )}
                  aria-invalid={Boolean(errors["cheque.number"])}
                  className="tabular-nums"
                />
              </Field>
              <Field
                label={t("banking:entry.chequeDate")}
                error={fieldError(errors["cheque.date"])}
                id={`${baseId}-chqdate`}
              >
                <Input
                  id={`${baseId}-chqdate`}
                  type="date"
                  value={draft.chequeDate}
                  disabled={disabled}
                  onChange={(e) => (
                    setChequeDateTouched(true),
                    patch({ chequeDate: e.target.value }),
                    clearError("cheque.date")
                  )}
                  aria-invalid={Boolean(errors["cheque.date"])}
                />
              </Field>
              {postDated ? (
                <div className="col-span-full">
                  <Alert
                    tone="warning"
                    title={t("banking:postDated.note", {
                      date: formatDate(draft.chequeDate),
                    })}
                  />
                </div>
              ) : null}
              {isReceipt ? (
                <Field
                  label={t("banking:entry.chequeBank")}
                  id={`${baseId}-chqbank`}
                >
                  <Input
                    id={`${baseId}-chqbank`}
                    value={draft.chequeBank}
                    maxLength={100}
                    autoComplete="off"
                    disabled={disabled}
                    onChange={(e) => patch({ chequeBank: e.target.value })}
                  />
                </Field>
              ) : null}
            </>
          ) : null}
          {showReference ? (
            <Field
              label={t("banking:entry.instrumentReference")}
              error={fieldError(errors["instrumentReference"])}
              id={`${baseId}-instref`}
            >
              <Input
                id={`${baseId}-instref`}
                value={draft.instrumentReference}
                maxLength={40}
                autoComplete="off"
                disabled={disabled}
                onChange={(e) => patch({ instrumentReference: e.target.value })}
              />
              <span className="text-xs text-text-muted">
                {t("banking:entry.instrumentReferenceHint")}
              </span>
            </Field>
          ) : null}
        </div>
      </SectionCard>

      {isParty ? (
        <SectionCard
          title={
            isReceipt
              ? t("banking:entry.section.allocateReceipt")
              : t("banking:entry.section.allocatePayment")
          }
          description={t("banking:entry.section.allocateHelp")}
          bodyClassName="p-0"
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={disabled || openItems.length === 0}
                onClick={allocateOldest}
              >
                {t("banking:allocation.oldestFirst")}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={
                  disabled || Object.keys(draft.allocations).length === 0
                }
                onClick={() => patch({ allocations: {} })}
              >
                {t("banking:allocation.clear")}
              </Button>
            </div>
          }
        >
          {partyId && matchableOutside ? (
            <div className="px-3 pt-3">
              <UnmatchedNotice partyId={partyId} amount={matchableOutside} canOpen={canOpenOnAccount} />
            </div>
          ) : null}
          {openItemsQuery.isLoading ? (
            <div className="flex flex-col gap-2 p-3" aria-busy="true">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </div>
          ) : openItemsQuery.error ? (
            <div className="p-3">
              <Alert
                tone="danger"
                title={translateApiError(openItemsQuery.error)}
                description={
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void openItemsQuery.refetch()}
                  >
                    {t("common:actions.retry")}
                  </Button>
                }
              />
            </div>
          ) : openItems.length === 0 ? (
            <p className="p-3 text-sm text-text-muted">
              {isReceipt
                ? t("banking:allocation.emptyReceipt")
                : t("banking:allocation.emptyPayment")}
            </p>
          ) : (
            <AllocationGrid
              items={openItems}
              amounts={draft.allocations}
              onChange={(key, amount) => {
                setDraft((prev) => ({
                  ...prev,
                  allocations: {
                    ...prev.allocations,
                    [key]: amount,
                  } as AllocationAmounts,
                }));
                clearError(`alloc.${key}`, "allocations");
              }}
              errors={errors}
              disabled={disabled}
              idBase={baseId}
              onAllocateOldest={allocateOldest}
            />
          )}
          {errors["allocations"] ? (
            <p className="px-3 pb-2 text-sm text-danger">
              {fieldError(errors["allocations"])}
            </p>
          ) : null}
        </SectionCard>
      ) : null}

      <SectionCard title={t("banking:entry.section.notes")}>
        <div className="grid gap-x-4 gap-y-4 md:grid-cols-2">
          <Field label={askedFor(t("banking:entry.reference"), rules.referenceRequired)} id={`${baseId}-ref`}>
            <Input
              id={`${baseId}-ref`}
              value={draft.reference}
              maxLength={60}
              autoComplete="off"
              disabled={disabled}
              onChange={(e) => patch({ reference: e.target.value })}
            />
          </Field>
          <Field label={askedFor(t("banking:entry.narration"), rules.narrationRequired)} id={`${baseId}-narr`}>
            <Textarea
              {...narrationProps(rules)}
              id={`${baseId}-narr`}
              value={draft.narration}
              maxLength={1000}
              rows={2}
              disabled={disabled}
              onChange={(e) => patch({ narration: e.target.value })}
            />
          </Field>
        </div>
      </SectionCard>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex items-start gap-2">
          <p className="text-xs text-text-subtle">
            {t("banking:entry.shortcuts")}
          </p>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setHelpOpen(true)}
          >
            <Keyboard aria-hidden="true" className="h-4 w-4" />
            {t("banking:entry.shortcutsButton")}
          </Button>
        </div>
        <dl
          className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 rounded-lg border border-border bg-surface p-5 text-sm shadow-card"
          data-testid="banking-footer"
        >
          <dt className="text-text-muted">{t("banking:footer.amount")}</dt>
          <dd className="text-right font-medium tabular-nums">
            {formatMoney(liveAmount(draft.amount))}
          </dd>
          {isParty ? (
            <>
              <dt className="text-text-muted">
                {t("banking:footer.allocated")}
              </dt>
              <dd className="text-right font-medium tabular-nums">
                {formatMoney(allocated)}
              </dd>
              <dt className="font-semibold text-text">
                {t("banking:footer.onAccount")}
              </dt>
              <dd className="flex flex-wrap items-center justify-end gap-2 text-right font-semibold tabular-nums text-text">
                {formatMoney(onAccount)}
                {isReceipt && hasOnAccount ? <AdvanceBadge /> : null}
              </dd>
              {hasOnAccount ? (
                <dd className="col-span-2 text-xs text-text-muted">
                  {isReceipt
                    ? t("banking:footer.advanceHint")
                    : t("banking:footer.onAccountHint")}
                </dd>
              ) : null}
            </>
          ) : null}
        </dl>
      </div>

      <FormActions
        className="rounded-lg border"
        start={
          <Button
            type="button"
            variant="ghost"
            onClick={onCancel}
            disabled={busy}
          >
            {t("common:actions.cancel")}
          </Button>
        }
        end={
          <>
            {draftAllowed ? (
              <SaveTip action="draft">
<Button
                type="button"
                variant={
                  postAllowedBase || submitAllowed ? "outline" : "primary"
                }
                loading={busy}
                onClick={() => void saveDraft()}
              >
                {reviewer
                  ? t("banking:entry.saveCorrection")
                  : t("banking:entry.saveDraft")}
              </Button>
</SaveTip>
            ) : null}
            {submitAllowed ? (
              <SaveTip action="submit">
<Button
                type="button"
                variant={postAllowedBase ? "outline" : "primary"}
                loading={busy}
                onClick={() => void saveAndSubmit()}
              >
                {t("banking:entry.saveAndSubmit")}
              </Button>
</SaveTip>
            ) : null}
            {postAllowedBase ? (
              <DisabledReason
                reason={
                  postDated
                    ? t("banking:postDated.postDisabled", {
                        date: formatDate(draft.chequeDate),
                      })
                    : undefined
                }
              >
                <SaveTip action="post">
<Button
                  type="button"
                  loading={busy}
                  disabled={postDated}
                  onClick={() => void saveAndPost()}
                >
                  {t("banking:entry.saveAndPost")}
                </Button>
</SaveTip>
              </DisabledReason>
            ) : null}
          </>
        }
      />
    </div>
  );

  return (
    <>
      <div onKeyDown={onFormKeyDown}>{form}</div>

      <BankingEntryShortcutSheet open={helpOpen} onOpenChange={setHelpOpen} />

      <Dialog open={newPartyOpen} onOpenChange={setNewPartyOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto pb-0">
          <DialogHeader>
            <DialogTitle>{t("banking:entry.newParty")}</DialogTitle>
            <DialogDescription>
              {t("banking:entry.newPartyBody")}
            </DialogDescription>
          </DialogHeader>
          <PartyForm
            mode="create"
            defaultPartyType={isReceipt ? "customer" : "supplier"}
            onSaved={(party) => {
              setNewPartyOpen(false);
              pickCounterparty({
                kind: "party",
                id: party.id,
                name: party.name,
                gstin: party.gstin,
                type: party.partyType,
              });
            }}
            onCancel={() => setNewPartyOpen(false)}
          />
        </DialogContent>
      </Dialog>

      {postTarget ? (
        <PostBankingDialog
          open
          onOpenChange={(open) => {
            if (!open) {
              const saved = postTarget;
              setPostTarget(null);
              // Closed without posting: the draft is saved; take the user to it.
              if (!dialogFinished.current)
                onDone(saved.document, "draft", { warnings: saved.warnings });
            }
          }}
          document={postTarget.document}
          warnings={postTarget.warnings}
          onConfirm={confirmPost}
          onSubmitInstead={submitInstead}
        />
      ) : null}
      {submitTarget ? (
        <SubmitForReviewDialog
          open
          onOpenChange={(open) => {
            if (!open) {
              const target = submitTarget;
              setSubmitTarget(null);
              if (!dialogFinished.current)
                onDone(target.saved.document, "draft", {
                  warnings: target.saved.warnings,
                });
            }
          }}
          reviewer={submitTarget.reviewer}
          onConfirm={() =>
            submitSaved(submitTarget.saved, submitTarget.reviewer)
          }
        />
      ) : null}
    </>
  );
}

function Field({
  label,
  error,
  id,
  children,
}: {
  label: string;
  error?: string | undefined;
  id: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium text-text">
        {label}
      </label>
      {children}
      {error ? <span className="text-xs text-danger">{error}</span> : null}
    </div>
  );
}

export const BankingDocumentEntry = withLeaveGuard(BankingDocumentEntryForm);
