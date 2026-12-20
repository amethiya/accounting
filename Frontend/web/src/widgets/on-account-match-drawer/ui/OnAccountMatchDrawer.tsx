import type {
  AllocationTargetType,
  OnAccountItem,
  VoucherSettlementDetail,
} from "@books/shared";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";

import {
  AllocationGrid,
  allocatedTotal,
  allocationKey,
  bankingDocumentPath,
  filledAllocationKeys,
  liveAmount,
  onAccountOf,
  oldestFirst,
  typedAmount,
  useBankingDocument,
  useInvalidateBanking,
  useOpenItems,
} from "../../../entities/banking-document/index.js";
import type {
  AllocationAmounts,
  FormErrors,
} from "../../../entities/banking-document/index.js";
import {
  OnAccountOriginChip,
  directionOfSide,
  rowsWithOwnMatches,
  useVoucherSettlements,
} from "../../../entities/banking-on-account/index.js";
import { ReallocateDialog } from "../../../features/reallocate-banking-document/index.js";
import { bankingKindOf, putVoucherSettlements } from "../../../shared/api/banking.js";
import { ApiError } from "../../../shared/api/client.js";
import { usePermission } from "../../../shared/hooks/usePermission.js";
import {
  encodeFieldIssue,
  translateApiError,
  useBankingTranslation,
} from "../../../shared/i18n/index.js";
import { formatDate } from "../../../shared/lib/dates.js";
import {
  absMoney,
  compareMoney,
  formatMoney,
} from "../../../shared/lib/money.js";
import { Alert, Button, Drawer, Skeleton, toast } from "../../../shared/ui/index.js";
import { isOnAccountPracticeControlled } from "../model/practiceControl.js";
import type { OnAccountPracticeControl } from "../model/practiceControl.js";

export interface OnAccountMatchDrawerProps {
  /** The row being matched; `null` keeps the drawer closed. */
  item: OnAccountItem | null;
  /** The server's company-wide practice-control fact from the list; absent means unknown, so read-only. */
  practiceControl?: OnAccountPracticeControl | undefined;
  onClose: () => void;
}

/**
 * The match drawer of the On account page (T-4213 D2/D3): one way to match whatever the money's origin. A voucher (statement row, manual
 * entry, journal) is matched through the on-account settlements call; a Banking receipt or payment goes through the existing
 * reallocation editor. Viewers without `banking.edit`, and the client of a practice-controlled company, see it read-only.
 */
export function OnAccountMatchDrawer({ item, practiceControl, onClose }: OnAccountMatchDrawerProps) {
  if (!item) return null;
  return item.kind === "voucher" ? (
    <VoucherMatch key={item.id} item={item} practiceControl={practiceControl} onClose={onClose} />
  ) : (
    <BankingDocumentMatch key={item.id} item={item} practiceControl={practiceControl} onClose={onClose} />
  );
}

function SourceSummary({ item, left }: { item: OnAccountItem; left: string }) {
  const { t } = useBankingTranslation();
  return (
    <section
      aria-label={t("banking:onAccount.drawer.source")}
      className="rounded-md border border-border bg-surface-muted p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex flex-wrap items-center gap-2 font-medium text-text">
          <span className="tabular-nums">{item.number ?? "—"}</span>
          <OnAccountOriginChip origin={item.origin} />
        </p>
        <p className="text-sm text-text-muted tabular-nums">{formatDate(item.date)}</p>
      </div>
      <p className="mt-1 text-sm text-text">{item.partyName}</p>
      {item.narration ? (
        <p className="mt-0.5 text-xs text-text-muted">{item.narration}</p>
      ) : null}
      <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
        <div>
          <dt className="text-xs text-text-muted">{t("banking:onAccount.col.amount")}</dt>
          <dd className="font-medium tabular-nums">{formatMoney(item.amount)}</dd>
        </div>
        <div>
          <dt className="text-xs text-text-muted">{t("banking:onAccount.col.matched")}</dt>
          <dd className="tabular-nums">{formatMoney(item.settled)}</dd>
        </div>
        <div>
          <dt className="text-xs text-text-muted">{t("banking:onAccount.drawer.leftToMatch")}</dt>
          <dd className="font-semibold tabular-nums text-text" data-testid="left-to-match">
            {formatMoney(left)}
          </dd>
        </div>
      </dl>
    </section>
  );
}

const amountsOf = (detail: VoucherSettlementDetail): AllocationAmounts => {
  const out: AllocationAmounts = {};
  for (const m of detail.settlements) out[allocationKey(m.targetType, m.targetId)] = m.amount;
  return out;
};

function VoucherMatch({ item, practiceControl, onClose }: { item: OnAccountItem; practiceControl: OnAccountPracticeControl | undefined; onClose: () => void }) {
  const { t } = useBankingTranslation();
  const invalidate = useInvalidateBanking();
  const canEdit = usePermission("banking.edit");
  const [serverBlocked, setServerBlocked] = useState(false);
  const detail = useVoucherSettlements(item.voucherId);
  // The voucher's own answer once loaded, else the list's company-wide one; fail-closed until either is known.
  const practiceControlled =
    serverBlocked ||
    (detail.data ? detail.data.postedChangeBlocked : isOnAccountPracticeControlled(practiceControl, item));
  const readOnly = !canEdit || practiceControlled;
  const openItems = useOpenItems(item.partyId, directionOfSide(item.side));
  const rows = useMemo(
    () => rowsWithOwnMatches(openItems.data?.items ?? [], detail.data?.settlements ?? []),
    [openItems.data, detail.data],
  );

  const [amounts, setAmounts] = useState<AllocationAmounts>({});
  const [errors, setErrors] = useState<FormErrors>({});
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // The token is the identity of what the server holds: a new token means a new set to show.
  const token = detail.data?.token;
  const [appliedToken, setAppliedToken] = useState<string | undefined>(undefined);
  if (detail.data && token !== appliedToken) {
    setAppliedToken(token);
    setAmounts(amountsOf(detail.data));
  }

  const keys = filledAllocationKeys(amounts, rows);
  const total = allocatedTotal(amounts);
  const left = onAccountOf(item.amount, amounts);
  const numberOf = (key: string): string =>
    rows.find((r) => allocationKey(r.targetType, r.targetId) === key)?.number ?? "";
  const dateOf = (key: string): string =>
    rows.find((r) => allocationKey(r.targetType, r.targetId) === key)?.date ?? "";

  function validate(): boolean {
    const next: FormErrors = {};
    for (const key of keys) {
      const row = rows.find((r) => allocationKey(r.targetType, r.targetId) === key);
      const text = typedAmount(amounts[key] ?? "");
      if (text === null)
        next[`alloc.${key}`] = encodeFieldIssue({ code: "MONEY_FORMAT_INVALID" });
      else if (row && compareMoney(text, absMoney(row.balance)) === 1)
        next[`alloc.${key}`] = encodeFieldIssue({
          code: "TOO_LARGE",
          params: { max: formatMoney(absMoney(row.balance)) },
        });
    }
    if (compareMoney(total, item.amount) === 1) next["allocations"] = "too_large";
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function reload() {
    const [fresh] = await Promise.all([detail.refetch(), openItems.refetch()]);
    if (fresh.data) setAmounts(amountsOf(fresh.data));
  }

  async function save() {
    if (!detail.data || !validate()) return;
    setBusy(true);
    setBanner(null);
    setNotice(null);
    try {
      await putVoucherSettlements(item.voucherId, {
        token: detail.data.token,
        allocations: keys.map((key) => {
          const [targetType, targetId] = key.split(":") as [AllocationTargetType, string];
          return { targetType, targetId, amount: typedAmount(amounts[key] ?? "") ?? liveAmount(amounts[key] ?? "") };
        }),
      });
      toast({ tone: "success", title: t("banking:onAccount.toast.saved") });
      void invalidate();
      onClose();
    } catch (error) {
      if (error instanceof ApiError && error.reason === "BANKING_SETTLEMENT_CHANGED") {
        setNotice(t("banking:onAccount.drawer.changed"));
        await reload();
      } else {
        if (error instanceof ApiError && error.reason === "REVIEW_PRACTICE_CONTROLLED") {
          setServerBlocked(true);
          setErrors({});
          if (detail.data) setAmounts(amountsOf(detail.data));
        }
        setBanner(translateApiError(error));
      }
    } finally {
      setBusy(false);
    }
  }

  const footer = (
    <div className="flex flex-col-reverse gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-end sm:px-6 [&_button]:w-full sm:[&_button]:w-auto">
      <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
        {readOnly ? t("banking:onAccount.drawer.close") : t("common:actions.cancel")}
      </Button>
      {readOnly ? null : (
        <Button
          type="button"
          loading={busy}
          onClick={() => void save()}
          disabled={detail.isLoading || Boolean(detail.error) || openItems.isLoading}
        >
          {t("banking:onAccount.drawer.save")}
        </Button>
      )}
    </div>
  );

  return (
    <Drawer
      open
      size="md"
      onOpenChange={(next) => !busy && !next && onClose()}
      title={t("banking:onAccount.drawer.title", { number: item.number ?? "" })}
      description={t(
        item.side === "credit"
          ? "banking:onAccount.drawer.bodyReceived"
          : "banking:onAccount.drawer.bodyPaid",
      )}
      footer={footer}
    >
      <div className="flex flex-col gap-4">
        <SourceSummary item={item} left={left} />
        {practiceControlled ? (
          <Alert tone="info" title={t("banking:onAccount.drawer.practice")} />
        ) : !canEdit ? (
          <Alert tone="info" title={t("banking:onAccount.drawer.readOnly")} />
        ) : null}
        {notice ? <Alert tone="warning" title={notice} /> : null}
        {banner ? <Alert tone="danger" title={banner} /> : null}
        {detail.isLoading || openItems.isLoading ? (
          <div className="flex flex-col gap-2" aria-busy="true">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
          </div>
        ) : detail.error || openItems.error ? (
          <Alert
            tone="danger"
            title={translateApiError(detail.error ?? openItems.error)}
            description={
              <Button type="button" variant="outline" size="sm" onClick={() => void reload()}>
                {t("common:actions.retry")}
              </Button>
            }
          />
        ) : (
          <>
            <section aria-label={t("banking:onAccount.drawer.current")} className="flex flex-col gap-2">
              <h3 className="text-sm font-medium text-text">{t("banking:onAccount.drawer.current")}</h3>
              {keys.length === 0 ? (
                <p className="text-sm text-text-muted">{t("banking:onAccount.drawer.noneYet")}</p>
              ) : (
                <ul className="divide-y divide-border rounded-md border border-border">
                  {keys.map((key) => (
                    <li key={key} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                      <span className="flex min-w-0 flex-col">
                        <span className="font-medium tabular-nums">{numberOf(key)}</span>
                        <span className="text-xs text-text-muted tabular-nums">{formatDate(dateOf(key))}</span>
                      </span>
                      <span className="flex items-center gap-3">
                        <span className="tabular-nums">{formatMoney(liveAmount(amounts[key] ?? ""))}</span>
                        {readOnly ? null : (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={busy}
                            aria-label={t("banking:onAccount.drawer.removeOf", { number: numberOf(key) })}
                            onClick={() =>
                              setAmounts((prev) => {
                                const { [key]: _gone, ...rest } = prev;
                                return rest;
                              })
                            }
                          >
                            {t("banking:onAccount.drawer.remove")}
                          </Button>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section aria-label={t("banking:onAccount.drawer.open")} className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-medium text-text">{t("banking:onAccount.drawer.open")}</h3>
                {readOnly ? null : (
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={rows.length === 0 || busy}
                      onClick={() => {
                        setErrors({});
                        setAmounts(oldestFirst(item.amount, rows));
                      }}
                    >
                      {t("banking:onAccount.drawer.fillOldest")}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={keys.length === 0 || busy}
                      onClick={() => setAmounts({})}
                    >
                      {t("banking:allocation.clear")}
                    </Button>
                  </div>
                )}
              </div>
              {rows.length === 0 ? (
                <p className="text-sm text-text-muted">
                  {item.side === "credit"
                    ? t("banking:allocation.emptyReceipt")
                    : t("banking:allocation.emptyPayment")}
                </p>
              ) : (
                <AllocationGrid
                  items={rows}
                  amounts={amounts}
                  onChange={(key, value) => {
                    setAmounts((prev) => ({ ...prev, [key]: value }));
                    setErrors((prev) => ({ ...prev, [`alloc.${key}`]: "", allocations: "" }));
                  }}
                  errors={errors}
                  disabled={readOnly || busy}
                  idBase={`match-${item.voucherId}`}
                  stacked
                  onAllocateOldest={() => setAmounts(oldestFirst(item.amount, rows))}
                />
              )}
              {errors["allocations"] ? (
                <p role="alert" className="text-sm text-danger">
                  {t("banking:onAccount.drawer.tooMuch", { amount: formatMoney(item.amount) })}
                </p>
              ) : null}
              <p className="flex flex-wrap items-center justify-end gap-x-4 gap-y-1 text-sm text-text-muted">
                <span>
                  {t("banking:onAccount.drawer.matchedNow")}{" "}
                  <span className="font-medium tabular-nums text-text">{formatMoney(total)}</span>
                </span>
                <span>
                  {t("banking:onAccount.drawer.leftToMatch")}{" "}
                  <span className="font-medium tabular-nums text-text">{formatMoney(left)}</span>
                </span>
              </p>
              <p className="text-xs text-text-muted">{t("banking:onAccount.drawer.booksUnchanged")}</p>
            </section>
          </>
        )}
      </div>
    </Drawer>
  );
}

function BankingDocumentMatch({ item, practiceControl, onClose }: { item: OnAccountItem; practiceControl: OnAccountPracticeControl | undefined; onClose: () => void }) {
  const { t } = useBankingTranslation();
  const canEdit = usePermission("banking.edit");
  const kind = bankingKindOf(item.bankingDocType ?? "receipt");
  const query = useBankingDocument(kind, item.id);
  const practiceControlled = isOnAccountPracticeControlled(practiceControl, item);
  const doc = query.data;

  // The existing reallocation editor (T-1611 D6) with the document's current allocations prefilled.
  if (doc && canEdit && !practiceControlled)
    return (
      <ReallocateDialog
        kind={kind}
        document={doc}
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
        onReallocated={onClose}
        onStale={() => void query.refetch()}
      />
    );

  return (
    <Drawer
      open
      size="md"
      onOpenChange={(next) => !next && onClose()}
      title={t("banking:onAccount.drawer.title", { number: item.number ?? "" })}
      description={t("banking:onAccount.drawer.bankingBody")}
      footer={
        <div className="flex justify-end px-4 py-3 sm:px-6">
          <Button type="button" variant="secondary" onClick={onClose}>
            {t("banking:onAccount.drawer.close")}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <SourceSummary item={item} left={item.unsettled} />
        {practiceControlled ? (
          <Alert tone="info" title={t("banking:onAccount.drawer.practice")} />
        ) : !canEdit ? (
          <Alert tone="info" title={t("banking:onAccount.drawer.readOnly")} />
        ) : null}
        {query.isLoading ? (
          <Skeleton className="h-16 w-full" />
        ) : query.error ? (
          <Alert tone="danger" title={translateApiError(query.error)} />
        ) : doc ? (
          <ul className="divide-y divide-border rounded-md border border-border">
            {doc.allocations.length === 0 ? (
              <li className="px-3 py-2 text-sm text-text-muted">{t("banking:confirmPost.noAllocations")}</li>
            ) : null}
            {doc.allocations.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                <span className="tabular-nums">{a.number}</span>
                <span className="tabular-nums">{formatMoney(a.amount)}</span>
              </li>
            ))}
          </ul>
        ) : null}
        <Link
          to={bankingDocumentPath(kind, item.id)}
          className="text-sm font-medium text-primary underline underline-offset-2"
        >
          {t("banking:onAccount.drawer.openDocument", { number: item.number ?? "" })}
        </Link>
      </div>
    </Drawer>
  );
}
