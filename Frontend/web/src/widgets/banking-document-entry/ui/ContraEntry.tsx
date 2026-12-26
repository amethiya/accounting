import type { BankingDocumentDetail } from "@books/shared";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";

import type { BankingDocumentEntryProps } from "./BankingDocumentEntry.js";
import {
  BankingIssuesBanner,
  CONTRA_INSTRUMENTS,
  bankingReviewType,
  contraDraftFromDocument,
  contraInstrumentAllowed,
  contraMovement,
  contraServerFormErrors,
  defaultContraInstrument,
  liveAmount,
  useBankingDefaults,
  useInvalidateBanking,
  validateContra,
} from "../../../entities/banking-document/index.js";
import type {
  ContraDraft,
  ContraInstrument,
  ContraSideKind,
  FormErrors,
} from "../../../entities/banking-document/index.js";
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
import {
  createBankingDocument,
  updateBankingDocument,
} from "../../../shared/api/banking.js";
import type { BankingWrite } from "../../../shared/api/banking.js";
import { ApiError } from "../../../shared/api/client.js";
import { fetchBankingPdf } from "../../../shared/api/printing.js";
import { usePermission } from "../../../shared/hooks/usePermission.js";
import {
  enumLabel,
  translateApiError,
  useBankingTranslation,
  useFieldErrorText,
} from "../../../shared/i18n/index.js";
import { todayIso } from "../../../shared/lib/dates.js";
import { attemptKeys } from "../../../shared/lib/idempotency.js";
import { formatMoney } from "../../../shared/lib/money.js";
import {
  Alert,
  Button,
  DecimalField,
  FormActions,
  Input,
  SectionCard,
  Select,
  Skeleton,
  Textarea,
  toast, SaveTip } from "../../../shared/ui/index.js";

/**
 * Contra entry (T-1613 D2): move money between two cash or bank accounts in one short form. From (credited) and To (debited) are
 * `Select`s over the company's cash and bank ledgers; the same account cannot be picked twice, and a hint names the movement (cash
 * deposit, cash withdrawal, bank transfer). Cash needs a cash account on one side; Cheque needs a bank account in From. No allocation
 * grid. The same actions as the receipt and payment form, by permission and review state; Ctrl/Cmd+Enter saves the draft.
 */
export function ContraEntry({
  mode,
  companyId,
  doc,
  directActionsAllowed = true,
  onDone,
  onCancel,
  onReload,
}: BankingDocumentEntryProps) {
  const reviewer = mode === "reviewer";
  const rules = useEntryRules("contra", !reviewer);
  const printAfterSave = usePrintAfterSave("contra", "banking.print", !reviewer);
  const { t } = useBankingTranslation();
  const fieldError = useFieldErrorText();
  const baseId = useId();
  const canCreate = usePermission("banking.create");
  const canEdit = usePermission("banking.edit");
  const canApprove = usePermission("banking.approve");
  const editing = mode === "edit" || reviewer;
  const draftAllowed = reviewer
    ? true
    : mode === "create"
      ? canCreate
      : canEdit;
  const postAllowed =
    !reviewer && draftAllowed && directActionsAllowed && canApprove;
  const submitAllowed =
    !reviewer && draftAllowed && directActionsAllowed && canCreate;

  const defaultsQuery = useBankingDefaults(companyId);
  const ledgers = useMemo(
    () => defaultsQuery.data?.cashBankLedgers ?? [],
    [defaultsQuery.data],
  );

  const [draft, setDraft] = useState<ContraDraft>(() =>
    doc
      ? contraDraftFromDocument(doc)
      : {
          date: todayIso(),
          fromLedgerId: "",
          toLedgerId: "",
          amount: "",
          instrument: "bank_transfer",
          chequeNumber: "",
          chequeDate: todayIso(),
          chequeBank: "",
          instrumentReference: "",
          reference: "",
          narration: "",
        },
  );
  const patch = (next: Partial<ContraDraft>) =>
    setDraft((prev) => ({ ...prev, ...next }));
  const [chequeDateTouched, setChequeDateTouched] = useState(
    Boolean(doc?.cheque),
  );
  const [errors, setErrors] = useState<FormErrors>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);
  const version = useRef(doc?.version ?? 0);
  const [keys] = useState(attemptKeys);
  const clearError = (...keys: string[]) =>
    setErrors((prev) =>
      Object.fromEntries(
        Object.entries(prev).filter(([k]) => !keys.includes(k)),
      ),
    );

  const kindOf = (id: string): ContraSideKind =>
    ledgers.find((l) => l.id === id)?.kind ?? null;
  const fromKind = kindOf(draft.fromLedgerId);
  const toKind = kindOf(draft.toLedgerId);
  const movement = contraMovement(fromKind, toKind);

  // Keep the mode valid for the pair picked: switch to the natural default when the current one no longer fits.
  useEffect(() => {
    if (!fromKind && !toKind) return;
    setDraft((prev) =>
      contraInstrumentAllowed(prev.instrument, fromKind, toKind)
        ? prev
        : { ...prev, instrument: defaultContraInstrument(fromKind, toKind) },
    );
  }, [fromKind, toKind]);

  // The cheque date follows the document date until the user sets it.
  useEffect(() => {
    if (!chequeDateTouched && draft.instrument === "cheque")
      setDraft((prev) =>
        prev.chequeDate === prev.date
          ? prev
          : { ...prev, chequeDate: prev.date },
      );
  }, [chequeDateTouched, draft.date, draft.instrument]);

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
  const reviewType = bankingReviewType("contras");

  function showServerError(error: unknown) {
    if (error instanceof ApiError) {
      const mapped = contraServerFormErrors(error.fieldIssues, error.reason);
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
    const built = validateContra(draft, { from: fromKind, to: toKind });
    setErrors(built.errors);
    if (!built.body || Object.keys(built.errors).length > 0) {
      setBanner(t("banking:entry.fixErrors"));
      return null;
    }
    setBusy(true);
    try {
      const saved =
        !editing || !doc
          ? await createBankingDocument(
              "contras",
              built.body,
              keys.keyFor(built.body),
            )
          : await updateBankingDocument(
              "contras",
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

  /** Saves the draft, then the post confirmation shows the Dr To / Cr From lines for exactly what was saved. */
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
      kind: "contras",
      id: postTarget.document.id,
      expectedVersion: postTarget.document.version,
    });
    dialogFinished.current = true;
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
      onDone(saved.document, "draft", {
        warnings: saved.warnings,
        submitError: translateApiError(error),
      });
    }
  }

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

  function onFormKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void saveDraft();
    }
  }

  // ------------------------------------------------------------------ view helpers
  const disabled = busy || !draftAllowed;
  const ledgerOptions = (
    excludeId: string,
    current: BankingDocumentDetail["cashBankLedger"] | null,
  ) => {
    const sorted = [...ledgers]
      .filter((l) => l.id !== excludeId)
      .sort((a, b) =>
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
    if (
      current &&
      current.id !== excludeId &&
      !options.some((o) => o.value === current.id)
    )
      options.push({ value: current.id, label: current.name });
    return options;
  };
  const fromOptions = ledgerOptions(
    draft.toLedgerId,
    doc?.cashBankLedger ?? null,
  );
  const toOptions = ledgerOptions(draft.fromLedgerId, doc?.contraTo ?? null);
  const isCheque = draft.instrument === "cheque";
  const showReference = draft.instrument !== "cash" && !isCheque;
  const chequeBlocked = fromKind === "cash";

  return (
    <>
      <div onKeyDown={onFormKeyDown} className="flex min-w-0 flex-col gap-4">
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
          title={t("banking:entry.section.accounts")}
          description={t("banking:entry.section.accountsHelp")}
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
              label={t("banking:contra.from")}
              error={fieldError(errors["fromLedgerId"])}
              id={`${baseId}-from`}
            >
              {defaultsQuery.isLoading ? (
                <Skeleton className="h-9 w-full" />
              ) : (
                <Select
                  id={`${baseId}-from`}
                  options={fromOptions}
                  value={draft.fromLedgerId}
                  placeholder={t("banking:entry.pickLedger")}
                  disabled={disabled}
                  onValueChange={(v) => (
                    patch({ fromLedgerId: v }),
                    clearError("fromLedgerId", "toLedgerId", "instrument")
                  )}
                  aria-invalid={Boolean(errors["fromLedgerId"])}
                />
              )}
            </Field>
            <Field
              label={t("banking:contra.to")}
              error={fieldError(errors["toLedgerId"])}
              id={`${baseId}-to`}
            >
              {defaultsQuery.isLoading ? (
                <Skeleton className="h-9 w-full" />
              ) : (
                <Select
                  id={`${baseId}-to`}
                  options={toOptions}
                  value={draft.toLedgerId}
                  placeholder={t("banking:entry.pickLedger")}
                  disabled={disabled}
                  onValueChange={(v) => (
                    patch({ toLedgerId: v }),
                    clearError("toLedgerId", "fromLedgerId", "instrument")
                  )}
                  aria-invalid={Boolean(errors["toLedgerId"])}
                />
              )}
            </Field>
            <div className="flex flex-col justify-end gap-1 md:col-span-2">
              <p
                className="text-sm text-text-muted"
                aria-live="polite"
                data-testid="contra-hint"
              >
                {movement ? (
                  <span className="font-medium text-text">
                    {t(`banking:contra.movement.${movement}`)}
                  </span>
                ) : (
                  t("banking:contra.hintEmpty")
                )}
              </p>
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
                onChange={(amount) => (patch({ amount }), clearError("amount"))}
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
              <span
                id={`${baseId}-mode`}
                className="text-sm font-medium text-text"
              >
                {t("banking:contra.mode")}
              </span>
              <div
                role="radiogroup"
                aria-labelledby={`${baseId}-mode`}
                className="inline-flex max-w-full flex-wrap items-center gap-0.5 self-start rounded-md border border-border bg-surface-muted p-0.5"
              >
                {CONTRA_INSTRUMENTS.map((value) => {
                  const allowed = contraInstrumentAllowed(
                    value,
                    fromKind,
                    toKind,
                  );
                  const checked = draft.instrument === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={checked}
                      disabled={disabled || !allowed}
                      onClick={() => (
                        patch({ instrument: value as ContraInstrument }),
                        clearError("instrument", "cheque.number", "cheque.date")
                      )}
                      className={`whitespace-nowrap rounded-sm px-3 py-1 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 ${checked ? "bg-surface text-text shadow-sm" : "text-text-muted hover:text-text"}`}
                    >
                      {enumLabel(t, "bankingInstrument", value)}
                    </button>
                  );
                })}
              </div>
              {chequeBlocked ? (
                <span className="text-xs text-text-muted">
                  {t("banking:contra.chequeNeedsBank")}
                </span>
              ) : null}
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
                      patch({
                        chequeNumber: e.target.value.replace(/\D/g, ""),
                      }),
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
                    max={draft.date || undefined}
                    disabled={disabled}
                    onChange={(e) => (
                      setChequeDateTouched(true),
                      patch({ chequeDate: e.target.value }),
                      clearError("cheque.date")
                    )}
                    aria-invalid={Boolean(errors["cheque.date"])}
                  />
                </Field>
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
                  onChange={(e) =>
                    patch({ instrumentReference: e.target.value })
                  }
                />
                <span className="text-xs text-text-muted">
                  {t("banking:entry.instrumentReferenceHint")}
                </span>
              </Field>
            ) : null}
          </div>
        </SectionCard>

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

        <dl
          className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 self-end rounded-lg border border-border bg-surface p-5 text-sm shadow-card lg:w-[22rem]"
          data-testid="banking-footer"
        >
          <dt className="text-text-muted">{t("banking:footer.amount")}</dt>
          <dd className="text-right font-medium tabular-nums">
            {formatMoney(liveAmount(draft.amount))}
          </dd>
        </dl>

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
                  variant={postAllowed || submitAllowed ? "outline" : "primary"}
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
                  variant={postAllowed ? "outline" : "primary"}
                  loading={busy}
                  onClick={() => void saveAndSubmit()}
                >
                  {t("banking:entry.saveAndSubmit")}
                </Button>
</SaveTip>
              ) : null}
              {postAllowed ? (
                <SaveTip action="post">
<Button
                  type="button"
                  loading={busy}
                  onClick={() => void saveAndPost()}
                >
                  {t("banking:entry.saveAndPost")}
                </Button>
</SaveTip>
              ) : null}
            </>
          }
        />
      </div>

      {postTarget ? (
        <PostBankingDialog
          open
          onOpenChange={(open) => {
            if (!open) {
              const saved = postTarget;
              setPostTarget(null);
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
