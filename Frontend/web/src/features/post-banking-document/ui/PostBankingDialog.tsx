import { voucherPreview as voucherPreviewSchema } from "@books/shared";
import type { BankingDocumentDetail, BankingIssue } from "@books/shared";
import { useEffect, useState } from "react";

import {
  AdvanceBadge,
  BankingIssuesBanner,
  isPostDated,
} from "../../../entities/banking-document/index.js";
import { ApiError } from "../../../shared/api/client.js";
import {
  enumLabel,
  translateApiError,
  useBankingTranslation,
} from "../../../shared/i18n/index.js";
import { formatDate } from "../../../shared/lib/dates.js";
import {
  formatMoney,
  isPositiveMoney,
  subMoney,
  sumMoney,
} from "../../../shared/lib/money.js";
import {
  Alert,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../../shared/ui/index.js";

export interface PostBankingDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The saved draft being posted: the dialog shows exactly what was saved. */
  document: BankingDocumentDetail;
  /** The server's warnings for what was saved (the save response's, or the document's own). */
  warnings: readonly BankingIssue[];
  /** Does the posting. Resolving closes the dialog; a thrown `REVIEW_SUBMISSION_REQUIRED` switches it to the "submit instead" explanation. */
  onConfirm: () => Promise<void>;
  /** Submits the saved draft for review instead (offered when review is on). Omit where the caller cannot submit. */
  onSubmitInstead?: (() => Promise<void>) | undefined;
}

/**
 * The one confirmation before a receipt or payment reaches the books (HANDOFF section 9.4, T-1611 D6): date, party or ledger, bank,
 * mode and reference, amount, each allocation (document, amount, balance after), what stays on account (with the advance note),
 * the number "assigned on posting", the voucher lines that will be written, every server warning, and the plain statement that a
 * posted entry cannot be edited, only voided and entered again (its allocations can be changed later). If the server answers
 * `REVIEW_SUBMISSION_REQUIRED` the dialog explains that review is on and offers Submit.
 */
export function PostBankingDialog({
  open,
  onOpenChange,
  document: doc,
  warnings,
  onConfirm,
  onSubmitInstead,
}: PostBankingDialogProps) {
  const { t } = useBankingTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reviewOn, setReviewOn] = useState(false);

  useEffect(() => {
    if (open) {
      setError(null);
      setReviewOn(false);
    }
  }, [open]);

  async function run(
    action: () => Promise<void>,
    onError: (e: unknown) => void,
  ) {
    setBusy(true);
    setError(null);
    try {
      await action();
      onOpenChange(false);
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
    }
  }

  const post = () =>
    run(onConfirm, (e) => {
      if (
        e instanceof ApiError &&
        (e.reason === "REVIEW_SUBMISSION_REQUIRED" ||
          e.code === "REVIEW_SUBMISSION_REQUIRED")
      )
        setReviewOn(true);
      else setError(translateApiError(e));
    });
  const submit = () =>
    run(onSubmitInstead ?? (async () => undefined), (e) =>
      setError(translateApiError(e)),
    );

  const parsed = voucherPreviewSchema.safeParse(doc.voucherPreview);
  const preview = parsed.success ? parsed.data : null;
  const isReceipt = doc.docType === "receipt";
  const isContra = doc.docType === "contra";
  const party = doc.counterparty?.name ?? "—";
  const bankHint = doc.cheque
    ? t("banking:confirmPost.chequeDetail", {
        number: doc.cheque.number,
        date: formatDate(doc.cheque.date),
      })
    : doc.instrumentReference
      ? t("banking:confirmPost.referenceDetail", {
          reference: doc.instrumentReference,
        })
      : null;
  const onAccount = doc.onAccountAmount;
  const isPartyDoc = doc.counterparty?.kind === "party";
  const hasOnAccount = isPartyDoc && isPositiveMoney(onAccount);
  const postDated = isPostDated(
    doc.instrument,
    doc.cheque?.date ?? "",
    doc.date,
  );
  /** A refund row's balance moves toward zero from below; a settle row's from above. */
  const balanceAfter = (
    a: BankingDocumentDetail["allocations"][number],
  ): string =>
    a.effect === "refund"
      ? sumMoney([a.currentBalance, a.amount])
      : subMoney(a.currentBalance, a.amount);
  const allocated = sumMoney(doc.allocations.map((a) => a.amount));

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {reviewOn
              ? t("banking:confirmPost.reviewTitle")
              : t("banking:confirmPost.title", {
                  type: enumLabel(t, "bankingDocType", doc.docType),
                })}
          </DialogTitle>
          <DialogDescription>
            {reviewOn
              ? t("banking:confirmPost.reviewBody")
              : t("banking:confirmPost.warning")}
          </DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-text-muted">{t("banking:confirmPost.date")}</dt>
          <dd className="font-medium tabular-nums">{formatDate(doc.date)}</dd>
          {isContra ? (
            <>
              <dt className="text-text-muted">
                {t("banking:contra.confirm.from")}
              </dt>
              <dd className="font-medium">{doc.cashBankLedger.name}</dd>
              <dt className="text-text-muted">
                {t("banking:contra.confirm.to")}
              </dt>
              <dd className="font-medium">{doc.contraTo?.name ?? "—"}</dd>
            </>
          ) : (
            <>
              <dt className="text-text-muted">
                {isReceipt
                  ? t("banking:confirmPost.from")
                  : t("banking:confirmPost.to")}
              </dt>
              <dd className="font-medium">{party}</dd>
              <dt className="text-text-muted">
                {isReceipt
                  ? t("banking:confirmPost.receivedInto")
                  : t("banking:confirmPost.paidFrom")}
              </dt>
              <dd className="font-medium">{doc.cashBankLedger.name}</dd>
            </>
          )}
          <dt className="text-text-muted">{t("banking:confirmPost.mode")}</dt>
          <dd className="font-medium">
            {enumLabel(t, "bankingInstrument", doc.instrument)}
            {bankHint ? (
              <span className="text-text-muted"> · {bankHint}</span>
            ) : null}
          </dd>
          <dt className="text-text-muted">{t("banking:confirmPost.number")}</dt>
          <dd className="font-medium tabular-nums">
            {doc.number ?? t("banking:confirmPost.numberOnPosting")}
          </dd>
          <dt className="font-semibold text-text">
            {t("banking:confirmPost.amount")}
          </dt>
          <dd className="font-semibold tabular-nums text-text">
            {formatMoney(doc.amount)}
          </dd>
        </dl>

        {doc.counterparty?.kind === "party" ? (
          <section
            aria-label={t("banking:confirmPost.allocations")}
            className="flex flex-col gap-1"
          >
            <p className="text-sm font-medium text-text">
              {t("banking:confirmPost.allocations")}
            </p>
            {doc.allocations.length > 0 ? (
              <div className="overflow-x-auto rounded-lg border border-border bg-surface">
                <table className="w-full border-collapse text-sm">
                  <thead className="bg-surface-muted text-xs font-medium uppercase tracking-wide text-text-muted">
                    <tr>
                      <th
                        scope="col"
                        className="px-3 py-2 text-left font-medium"
                      >
                        {t("banking:allocation.col.document")}
                      </th>
                      <th
                        scope="col"
                        className="px-3 py-2 text-right font-medium"
                      >
                        {t("banking:confirmPost.allocated")}
                      </th>
                      <th
                        scope="col"
                        className="px-3 py-2 text-right font-medium"
                      >
                        {t("banking:confirmPost.balanceAfter")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {doc.allocations.map((a) => (
                      <tr
                        key={a.id}
                        className="border-t border-border hover:bg-surface-muted"
                      >
                        <td className="px-3 py-2">
                          {a.number}
                          {a.effect === "refund" ? (
                            <span className="ml-1 text-xs text-text-muted">
                              (
                              {enumLabel(
                                t,
                                "bankingAllocationEffect",
                                "refund",
                              )}
                              )
                            </span>
                          ) : null}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {formatMoney(a.amount)}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {formatMoney(balanceAfter(a))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-border-strong font-semibold">
                      <td className="px-3 py-2">
                        {t("banking:confirmPost.allocatedTotal")}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {formatMoney(allocated)}
                      </td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>
            ) : (
              <p className="text-sm text-text-muted">
                {t("banking:confirmPost.noAllocations")}
              </p>
            )}
            {isPartyDoc ? (
              <p className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-text-muted">
                  {t("banking:confirmPost.onAccount")}
                </span>
                <span className="font-medium tabular-nums">
                  {formatMoney(onAccount)}
                </span>
                {hasOnAccount && doc.advanceFlag ? <AdvanceBadge /> : null}
              </p>
            ) : null}
            {hasOnAccount && doc.advanceFlag ? (
              <p className="text-xs text-text-muted">
                {t("banking:confirmPost.advanceNote")}
              </p>
            ) : null}
          </section>
        ) : null}

        {preview && !reviewOn ? (
          <section
            aria-label={t("banking:confirmPost.voucher")}
            className="flex flex-col gap-1"
          >
            <p className="text-sm font-medium text-text">
              {t("banking:confirmPost.voucherTitle", {
                type: enumLabel(t, "bankingDocType", doc.docType),
              })}
            </p>
            <div className="overflow-x-auto rounded-lg border border-border bg-surface">
              <table className="w-full border-collapse text-sm">
                <thead className="bg-surface-muted text-xs font-medium uppercase tracking-wide text-text-muted">
                  <tr>
                    <th scope="col" className="px-3 py-2 text-left font-medium">
                      {t("banking:confirmPost.side")}
                    </th>
                    <th scope="col" className="px-3 py-2 text-left font-medium">
                      {t("banking:confirmPost.ledger")}
                    </th>
                    <th
                      scope="col"
                      className="px-3 py-2 text-right font-medium"
                    >
                      {t("banking:confirmPost.voucherAmount")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {preview.lines.map((line, i) => {
                    const isDebit = isPositiveMoney(line.debit);
                    return (
                      <tr
                        key={`${line.ledgerId}-${i}`}
                        className="border-t border-border"
                      >
                        <td className="px-3 py-2 text-text-muted">
                          {enumLabel(t, "drCr", isDebit ? "dr" : "cr")}
                        </td>
                        <td className="px-3 py-2">{line.ledgerName}</td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {formatMoney(isDebit ? line.debit : line.credit)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}

        {postDated ? (
          <Alert
            tone="warning"
            title={t("banking:postDated.note", {
              date: formatDate(doc.cheque?.date ?? doc.date),
            })}
          />
        ) : null}
        <BankingIssuesBanner warnings={warnings} />
        {error ? <Alert tone="danger" title={error} /> : null}
        <DialogFooter>
          <Button
            type="button"
            variant="secondary"
            onClick={() => onOpenChange(false)}
            disabled={busy}
          >
            {t("common:actions.cancel")}
          </Button>
          {reviewOn ? (
            onSubmitInstead ? (
              <Button
                type="button"
                loading={busy}
                onClick={() => void submit()}
              >
                {t("banking:confirmPost.submitInstead")}
              </Button>
            ) : null
          ) : (
            <Button
              type="button"
              loading={busy}
              disabled={postDated}
              onClick={() => void post()}
            >
              {t("banking:confirmPost.confirm")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
