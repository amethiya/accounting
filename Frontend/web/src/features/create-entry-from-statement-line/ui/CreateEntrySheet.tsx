import type { StatementLine } from "@books/shared";
import { useEffect, useId, useMemo, useState } from "react";

import {
  AllocationGrid,
  BankingCounterpartyCombobox,
  allocatedTotal,
  bankingServerFormErrors,
  filledAllocationKeys,
  oldestFirst,
  onAccountOf,
  useOpenItems,
} from "../../../entities/banking-document/index.js";
import type {
  AllocationAmounts,
  BankingCounterpartyValue,
  FormErrors,
} from "../../../entities/banking-document/index.js";
import { magnitude } from "../../../entities/recon-match/index.js";
import type { BankingWrite } from "../../../shared/api/banking.js";
import { ApiError } from "../../../shared/api/client.js";
import { usePermission } from "../../../shared/hooks/usePermission.js";
import {
  encodeFieldIssue,
  translateApiError,
  useBankingTranslation,
  useFieldErrorText,
} from "../../../shared/i18n/index.js";
import { formatDate } from "../../../shared/lib/dates.js";
import {
  compareMoney,
  completeTypedAmount,
  formatMoney,
  isPositiveMoney,
} from "../../../shared/lib/money.js";
import {
  Alert,
  Badge,
  Button,
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  Textarea,
} from "../../../shared/ui/index.js";
import { useCreateEntryFromLine } from "../model/useCreateEntryFromLine.js";

export type EntryFromLineIntent = "draft" | "submit" | "post";

export interface CreateEntrySheetProps {
  bankAccountId: string;
  /** The unmatched bank line to book; `null` closes the sheet. */
  line: StatementLine | null;
  onClose: () => void;
  /**
   * The draft is saved. The caller finishes what the user asked for: nothing more for a draft, the confirmation dialog for "post", the
   * submit-for-review step for "submit" (those belong to other slices, so the page wires them).
   */
  onSaved: (
    saved: BankingWrite,
    intent: EntryFromLineIntent,
    direction: "receipt" | "payment",
  ) => void;
}

/**
 * Entry from a bank line (T-1614 D6): a compact receipt (money in) or payment (money out). Date, amount and bank come from the line and
 * are shown, not editable. Pick who it is from or to: a party (its open items appear for allocation) or a ledger such as Interest
 * Received or Bank Charges. Narration starts as the line's own text. "Save & post" needs `banking.approve`; the confirmation with the voucher
 * is the caller's (HANDOFF section 9.4).
 */
export function CreateEntrySheet({
  bankAccountId,
  line,
  onClose,
  onSaved,
}: CreateEntrySheetProps) {
  return (
    <Sheet open={line !== null} onOpenChange={(open) => !open && onClose()}>
      {line ? (
        <SheetContent>
          <SheetForm
            key={line.txnId}
            bankAccountId={bankAccountId}
            line={line}
            onClose={onClose}
            onSaved={onSaved}
          />
        </SheetContent>
      ) : null}
    </Sheet>
  );
}

function SheetForm({
  bankAccountId,
  line,
  onClose,
  onSaved,
}: CreateEntrySheetProps & { line: StatementLine }) {
  const { t } = useBankingTranslation();
  const fieldError = useFieldErrorText();
  const baseId = useId();
  const canCreate = usePermission("banking.create");
  const canApprove = usePermission("banking.approve");
  const direction: "receipt" | "payment" = line.amount.startsWith("-")
    ? "payment"
    : "receipt";
  const amount = magnitude(line.amount);
  const mutation = useCreateEntryFromLine(bankAccountId, line.txnId);

  const [counterparty, setCounterparty] =
    useState<BankingCounterpartyValue | null>(null);
  const [allocations, setAllocations] = useState<AllocationAmounts>({});
  const [narration, setNarration] = useState(line.narration ?? "");
  const [errors, setErrors] = useState<FormErrors>({});
  const [banner, setBanner] = useState<string | null>(null);

  const partyId = counterparty?.kind === "party" ? counterparty.id : null;
  const openItemsQuery = useOpenItems(partyId, direction);
  const openItems = useMemo(
    () => openItemsQuery.data?.items ?? [],
    [openItemsQuery.data],
  );
  const onAccount = onAccountOf(amount, allocations);

  // Ledger counterparties carry no allocations.
  useEffect(() => {
    if (!partyId) setAllocations({});
  }, [partyId]);

  async function save(intent: EntryFromLineIntent) {
    setBanner(null);
    const next: FormErrors = {};
    if (!counterparty)
      next["counterparty"] = encodeFieldIssue({ code: "REQUIRED" });
    const keys = partyId ? filledAllocationKeys(allocations, openItems) : [];
    if (compareMoney(allocatedTotal(allocations), amount) === 1)
      next["allocations"] = encodeFieldIssue({
        code: "TOO_LARGE",
        params: { max: formatMoney(amount) },
      });
    setErrors(next);
    if (Object.keys(next).length > 0 || !counterparty) {
      setBanner(t("banking:entry.fixErrors"));
      return;
    }
    const text = narration.trim();
    try {
      const saved = await mutation.mutateAsync({
        counterparty:
          counterparty.kind === "party"
            ? { kind: "party", partyId: counterparty.id }
            : { kind: "ledger", ledgerId: counterparty.id },
        ...(keys.length > 0
          ? {
              allocations: keys.map((key) => {
                const [targetType, targetId] = key.split(":") as [
                  "sales_invoice" | "purchase_bill" | "expense",
                  string,
                ];
                return {
                  targetType,
                  targetId,
                  amount: completeTypedAmount(allocations[key] ?? ""),
                };
              }),
            }
          : {}),
        ...(text ? { narration: text } : {}),
      });
      onSaved(saved, intent, direction);
    } catch (e) {
      if (e instanceof ApiError) {
        const mapped = bankingServerFormErrors(
          e.fieldIssues,
          e.reason,
          e.params,
          keys,
        );
        if (Object.keys(mapped).length > 0)
          setErrors((prev) => ({ ...prev, ...mapped }));
      }
      setBanner(translateApiError(e));
    }
  }

  const busy = mutation.isPending;
  return (
    <>
      <SheetHeader>
        <SheetTitle>
          {direction === "receipt"
            ? t("banking:reconciliation.entry.titleReceipt")
            : t("banking:reconciliation.entry.titlePayment")}
        </SheetTitle>
        <SheetDescription>
          {t("banking:reconciliation.entry.body")}
        </SheetDescription>
      </SheetHeader>
      <SheetBody>
        <div className="flex flex-col gap-4">
          {banner ? <Alert tone="danger" title={banner} /> : null}
          <dl className="grid grid-cols-2 gap-3 rounded-md border border-border bg-surface-muted p-3 text-sm">
            <div>
              <dt className="text-xs text-text-muted">
                {t("banking:reconciliation.entry.date")}
              </dt>
              <dd className="font-medium tabular-nums">{formatDate(line.date)}</dd>
            </div>
            <div>
              <dt className="text-xs text-text-muted">
                {t("banking:reconciliation.entry.amount")}
              </dt>
              <dd
                className={`font-medium tabular-nums ${direction === "receipt" ? "text-success" : "text-text"}`}
              >
                {formatMoney(amount)}
              </dd>
            </div>
            <div className="col-span-2">
              <dt className="text-xs text-text-muted">
                {t("banking:reconciliation.entry.fromBank")}
              </dt>
              <dd className="break-words text-text">
                {line.narration ?? line.reference ?? "—"}
              </dd>
            </div>
          </dl>

          <div className="flex flex-col gap-1">
            <label
              htmlFor={`${baseId}-counterparty`}
              className="text-sm font-medium text-text"
            >
              {direction === "receipt"
                ? t("banking:reconciliation.entry.receivedFrom")
                : t("banking:reconciliation.entry.paidTo")}
            </label>
            <BankingCounterpartyCombobox
              id={`${baseId}-counterparty`}
              value={counterparty}
              onChange={(v) => {
                setCounterparty(v);
                setAllocations({});
                setErrors({});
              }}
              includeLedgers
              clearable
              disabled={busy}
              aria-invalid={Boolean(errors["counterparty"])}
            />
            <p className="text-xs text-text-subtle">
              {t("banking:reconciliation.entry.counterpartyHint")}
            </p>
            {errors["counterparty"] ? (
              <span className="text-xs text-danger">
                {fieldError(errors["counterparty"])}
              </span>
            ) : null}
          </div>

          {partyId ? (
            <div className="flex flex-col rounded-md border border-border bg-surface">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2">
                <span className="text-sm font-medium">
                  {t("banking:reconciliation.entry.allocate")}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy || openItems.length === 0}
                  onClick={() => setAllocations(oldestFirst(amount, openItems))}
                >
                  {t("banking:allocation.oldestFirst")}
                </Button>
              </div>
              {openItemsQuery.isLoading ? (
                <p className="p-3 text-sm text-text-muted">
                  {t("banking:reconciliation.loading")}
                </p>
              ) : openItems.length === 0 ? (
                <p className="p-3 text-sm text-text-muted">
                  {direction === "receipt"
                    ? t("banking:allocation.emptyReceipt")
                    : t("banking:allocation.emptyPayment")}
                </p>
              ) : (
                <AllocationGrid
                  items={openItems}
                  amounts={allocations}
                  onChange={(key, value) => {
                    setAllocations((prev) => ({ ...prev, [key]: value }));
                    setErrors((prev) => {
                      const { allocations: _a, [`alloc.${key}`]: _b, ...rest } = prev;
                      return rest;
                    });
                  }}
                  errors={errors}
                  disabled={busy}
                  idBase={baseId}
                  onAllocateOldest={() =>
                    setAllocations(oldestFirst(amount, openItems))
                  }
                />
              )}
              {errors["allocations"] ? (
                <p className="px-3 pb-2 text-sm text-danger">
                  {fieldError(errors["allocations"])}
                </p>
              ) : null}
              {isPositiveMoney(onAccount) && openItems.length > 0 ? (
                <p className="flex items-center gap-2 border-t border-border px-3 py-2 text-sm text-text-muted">
                  <Badge variant="info">{t("banking:footer.onAccount")}</Badge>
                  <span className="tabular-nums">{formatMoney(onAccount)}</span>
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-col gap-1">
            <label
              htmlFor={`${baseId}-narration`}
              className="text-sm font-medium text-text"
            >
              {t("banking:entry.narration")}
            </label>
            <Textarea
              id={`${baseId}-narration`}
              value={narration}
              rows={2}
              maxLength={1000}
              disabled={busy}
              onChange={(e) => setNarration(e.target.value)}
            />
          </div>
        </div>
      </SheetBody>
      <SheetFooter>
        <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
          {t("common:actions.cancel")}
        </Button>
        {canCreate ? (
          <>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => void save("draft")}
            >
              {t("banking:entry.saveDraft")}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => void save("submit")}
            >
              {t("banking:entry.saveAndSubmit")}
            </Button>
          </>
        ) : null}
        {canApprove ? (
          <Button
            type="button"
            loading={busy}
            onClick={() => void save("post")}
          >
            {t("banking:entry.saveAndPost")}
          </Button>
        ) : null}
      </SheetFooter>
    </>
  );
}
