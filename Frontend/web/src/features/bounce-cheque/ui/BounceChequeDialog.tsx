import { voucherPreview as voucherPreviewSchema } from "@books/shared";
import type { BouncePreviewBody } from "@books/shared";
import { useEffect, useMemo, useRef, useState } from "react";

import { useBankingDefaults } from "../../../entities/banking-document/index.js";
import { ApiError } from "../../../shared/api/client.js";
import {
  enumLabel,
  translateApiError,
  useBankingTranslation,
} from "../../../shared/i18n/index.js";
import { formatDate, todayIso } from "../../../shared/lib/dates.js";
import {
  completeTypedAmount,
  formatMoney,
  isPositiveMoney,
  normalizeDecimalInput,
} from "../../../shared/lib/money.js";
import {
  Alert,
  Button,
  DecimalField,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Select,
  toast,
} from "../../../shared/ui/index.js";
import {
  useBounceCheque,
  useBounceChequePreview,
} from "../model/useBounceCheque.js";

export interface BounceChequeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  cheque: {
    documentId: string;
    version: number;
    chequeNumber: string;
    /** Contra cheques have no bank-charges field (T-1613 D5). */
    isContra: boolean;
    /** Earliest sensible bounce date: the document date (optional). */
    documentDate?: string | undefined;
  };
  onBounced?: (() => void) | undefined;
}

const REASON_KEYS = [
  "insufficientFunds",
  "signatureMismatch",
  "paymentStopped",
  "accountClosed",
] as const;
const NO_LEDGER = "none";

/**
 * Bounce a cheque (`banking.approve`, T-1613 D5, Q-BNK-06 A, Q-BNK-10 A): date, required reason (quick picks or free text), optional
 * bank charges with their ledger. Preview shows the reversing voucher lines and the invoices or bills that reopen with their new
 * balances; only Confirm bounce posts, and it says the original entry stays and the reversal cannot be undone (HANDOFF section 9.4).
 * Any change to the inputs discards the preview so what is confirmed is what was shown.
 */
export function BounceChequeDialog({
  open,
  onOpenChange,
  cheque,
  onBounced,
}: BounceChequeDialogProps) {
  const { t } = useBankingTranslation();
  const defaults = useBankingDefaults().data;
  const previewMutation = useBounceChequePreview();
  const bounceMutation = useBounceCheque();
  const ledgers = defaults?.counterpartyLedgers ?? [];
  const bankChargesLedger = ledgers.find(
    (l) => l.name.trim().toLowerCase() === "bank charges",
  );

  const [date, setDate] = useState(todayIso());
  const [reason, setReason] = useState("");
  const [chargeAmount, setChargeAmount] = useState("");
  const [chargeLedgerId, setChargeLedgerId] = useState(NO_LEDGER);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    reason?: string;
    charges?: string;
  }>({});

  const bankChargesLedgerId = bankChargesLedger?.id;
  const wasOpen = useRef(false);
  const ledgerTouched = useRef(false);
  // One effect (T-4215 D4): reset on open, and let the defaults arrive late (the ledger list loads after the dialog opens)
  // without overriding a ledger the person already picked.
  useEffect(() => {
    const justOpened = open && !wasOpen.current;
    wasOpen.current = open;
    if (justOpened) {
      ledgerTouched.current = false;
      setDate(todayIso());
      setReason("");
      setChargeAmount("");
      setChargeLedgerId(bankChargesLedgerId ?? NO_LEDGER);
      setError(null);
      setFieldErrors({});
      previewMutation.reset();
      bounceMutation.reset();
    } else if (open && !ledgerTouched.current && bankChargesLedgerId) {
      setChargeLedgerId((current) =>
        current === NO_LEDGER ? bankChargesLedgerId : current,
      );
    }
  }, [open, bankChargesLedgerId, previewMutation, bounceMutation]);

  const preview = previewMutation.data;
  const parsedVoucher = useMemo(
    () => (preview ? voucherPreviewSchema.safeParse(preview.voucherPreview) : null),
    [preview],
  );
  const busy = previewMutation.isPending || bounceMutation.isPending;

  function invalidatePreview() {
    if (previewMutation.data || previewMutation.isError) previewMutation.reset();
    setError(null);
  }

  /** Validates and builds the shared body, or returns null after flagging the field. */
  function buildInput(): {
    preview: BouncePreviewBody;
    reason: string;
  } | null {
    const errs: { reason?: string; charges?: string } = {};
    const trimmedReason = reason.trim();
    if (!trimmedReason) errs.reason = t("banking:cheques.bounce.reasonRequired");
    let charges: BouncePreviewBody["charges"];
    const typed = completeTypedAmount(chargeAmount);
    if (!cheque.isContra && typed !== "") {
      const amount = normalizeDecimalInput(typed, 2);
      if (amount === null || !isPositiveMoney(amount))
        errs.charges = t("banking:cheques.bounce.chargesInvalid");
      else if (chargeLedgerId === NO_LEDGER)
        errs.charges = t("banking:cheques.bounce.chargesLedgerRequired");
      else charges = { amount, ledgerId: chargeLedgerId };
    }
    if (!date) setError(t("banking:cheques.bounce.dateRequired"));
    setFieldErrors(errs);
    if (errs.reason || errs.charges || !date) return null;
    return {
      preview: { bouncedOn: date, ...(charges ? { charges } : {}) },
      reason: trimmedReason,
    };
  }

  async function runPreview() {
    setError(null);
    const input = buildInput();
    if (!input) return;
    try {
      await previewMutation.mutateAsync({
        documentId: cheque.documentId,
        body: input.preview,
      });
    } catch (e) {
      setError(translateApiError(e));
    }
  }

  async function confirm() {
    setError(null);
    const input = buildInput();
    if (!input || !preview) return;
    try {
      await bounceMutation.mutateAsync({
        documentId: cheque.documentId,
        body: {
          expectedVersion: cheque.version,
          bouncedOn: input.preview.bouncedOn,
          reason: input.reason,
          ...(input.preview.charges ? { charges: input.preview.charges } : {}),
          confirmed: true,
        },
      });
      toast({
        tone: "success",
        title: t("banking:cheques.toast.bounced", {
          number: cheque.chequeNumber,
        }),
      });
      onOpenChange(false);
      onBounced?.();
    } catch (e) {
      if (
        e instanceof ApiError &&
        (e.reason === "BANKING_CHEQUE_CLEARED" ||
          e.code === "BANKING_CHEQUE_CLEARED")
      )
        setError(t("banking:cheques.bounce.cleared"));
      else setError(translateApiError(e));
    }
  }

  const ledgerOptions = [
    { value: NO_LEDGER, label: t("banking:cheques.bounce.chargesLedgerNone") },
    ...ledgers.map((l) => ({ value: l.id, label: l.name })),
  ];

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {t("banking:cheques.bounce.title", { number: cheque.chequeNumber })}
          </DialogTitle>
          <DialogDescription>
            {t("banking:cheques.bounce.body")}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="bounce-date" className="text-sm font-medium text-text">
              {t("banking:cheques.bounce.date")}
            </label>
            <Input
              id="bounce-date"
              type="date"
              value={date}
              {...(cheque.documentDate ? { min: cheque.documentDate } : {})}
              max={todayIso()}
              onChange={(e) => {
                setDate(e.target.value);
                invalidatePreview();
              }}
              disabled={busy}
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="bounce-reason" className="text-sm font-medium text-text">
              {t("banking:cheques.bounce.reason")}
            </label>
            <div className="flex flex-wrap gap-1" role="group" aria-label={t("banking:cheques.bounce.quickPicks")}>
              {REASON_KEYS.map((key) => {
                const label = t(`banking:cheques.bounce.reasons.${key}`);
                return (
                  <Button
                    key={key}
                    type="button"
                    size="sm"
                    variant={reason === label ? "secondary" : "outline"}
                    aria-pressed={reason === label}
                    disabled={busy}
                    onClick={() => {
                      setReason(label);
                      invalidatePreview();
                    }}
                  >
                    {label}
                  </Button>
                );
              })}
            </div>
            <Input
              id="bounce-reason"
              value={reason}
              maxLength={200}
              aria-invalid={Boolean(fieldErrors.reason)}
              onChange={(e) => {
                setReason(e.target.value);
                invalidatePreview();
              }}
              disabled={busy}
            />
            {fieldErrors.reason ? (
              <p role="alert" className="text-xs text-danger">
                {fieldErrors.reason}
              </p>
            ) : null}
          </div>

          {cheque.isContra ? null : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1">
                <label htmlFor="bounce-charges" className="text-sm font-medium text-text">
                  {t("banking:cheques.bounce.charges")}
                </label>
                <DecimalField
                  id="bounce-charges"
                  value={chargeAmount}
                  onChange={(v) => {
                    setChargeAmount(v);
                    invalidatePreview();
                  }}
                  maxDp={2}
                  padTo={2}
                  prefix="₹"
                  preview={() => null}
                  disabled={busy}
                  aria-invalid={Boolean(fieldErrors.charges)}
                  className="text-right"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="bounce-charges-ledger" className="text-sm font-medium text-text">
                  {t("banking:cheques.bounce.chargesLedger")}
                </label>
                <Select
                  id="bounce-charges-ledger"
                  options={ledgerOptions}
                  value={chargeLedgerId}
                  onValueChange={(v) => {
                    ledgerTouched.current = true;
                    setChargeLedgerId(v);
                    invalidatePreview();
                  }}
                  disabled={busy}
                />
              </div>
              {fieldErrors.charges ? (
                <p role="alert" className="text-xs text-danger sm:col-span-2">
                  {fieldErrors.charges}
                </p>
              ) : null}
            </div>
          )}
        </div>

        {preview ? (
          <section
            aria-label={t("banking:cheques.bounce.previewTitle")}
            className="flex flex-col gap-3"
          >
            {parsedVoucher?.success ? (
              <div className="flex flex-col gap-1">
                <p className="text-sm font-medium text-text">
                  {t("banking:cheques.bounce.voucherTitle", {
                    date: formatDate(date),
                  })}
                </p>
                <div className="overflow-x-auto rounded-md border border-border bg-surface">
                  <table className="w-full border-collapse text-sm">
                    <thead className="bg-header text-xs font-semibold text-header-foreground">
                      <tr>
                        <th scope="col" className="px-2 py-1 text-left font-medium">
                          {t("banking:confirmPost.side")}
                        </th>
                        <th scope="col" className="px-2 py-1 text-left font-medium">
                          {t("banking:confirmPost.ledger")}
                        </th>
                        <th scope="col" className="px-2 py-1 text-right font-medium">
                          {t("banking:confirmPost.voucherAmount")}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {parsedVoucher.data.lines.map((line, i) => {
                        const isDebit = isPositiveMoney(line.debit);
                        return (
                          <tr key={`${line.ledgerId}-${i}`} className="border-t border-border">
                            <td className="px-2 py-1 text-text-muted">
                              {enumLabel(t, "drCr", isDebit ? "dr" : "cr")}
                            </td>
                            <td className="px-2 py-1">{line.ledgerName}</td>
                            <td className="px-2 py-1 text-right tabular-nums">
                              {formatMoney(isDebit ? line.debit : line.credit)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}
            <div className="flex flex-col gap-1">
              <p className="text-sm font-medium text-text">
                {t("banking:cheques.bounce.reopenTitle")}
              </p>
              {preview.releasedAllocations.length > 0 ? (
                <div className="overflow-x-auto rounded-md border border-border bg-surface">
                  <table className="w-full border-collapse text-sm">
                    <thead className="bg-header text-xs font-semibold text-header-foreground">
                      <tr>
                        <th scope="col" className="px-2 py-1 text-left font-medium">
                          {t("banking:allocation.col.document")}
                        </th>
                        <th scope="col" className="px-2 py-1 text-right font-medium">
                          {t("banking:cheques.bounce.reopens")}
                        </th>
                        <th scope="col" className="px-2 py-1 text-right font-medium">
                          {t("banking:cheques.bounce.balanceAfter")}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {preview.releasedAllocations.map((r) => (
                        <tr key={`${r.targetType}-${r.number}`} className="border-t border-border">
                          <td className="px-2 py-1">{r.number}</td>
                          <td className="px-2 py-1 text-right tabular-nums">
                            {formatMoney(r.amount)}
                          </td>
                          <td className="px-2 py-1 text-right tabular-nums">
                            {formatMoney(r.balanceAfter)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-sm text-text-muted">
                  {t("banking:cheques.bounce.reopenNone")}
                </p>
              )}
            </div>
            <Alert
              tone="warning"
              title={t("banking:cheques.bounce.warning", {
                date: formatDate(date),
              })}
            />
          </section>
        ) : null}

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
          {preview ? (
            <Button
              type="button"
              variant="danger"
              loading={bounceMutation.isPending}
              onClick={() => void confirm()}
            >
              {t("banking:cheques.bounce.confirm")}
            </Button>
          ) : (
            <Button
              type="button"
              loading={previewMutation.isPending}
              onClick={() => void runPreview()}
            >
              {t("banking:cheques.bounce.preview")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
