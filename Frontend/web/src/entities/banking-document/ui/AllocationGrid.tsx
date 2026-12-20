import type { OpenItem } from "@books/shared";
import type { KeyboardEvent } from "react";

import {
  enumLabel,
  useBankingTranslation,
  useFieldErrorText,
} from "../../../shared/i18n/index.js";
import { formatDate } from "../../../shared/lib/dates.js";
import { formatMoney, isPositiveMoney } from "../../../shared/lib/money.js";
import { DecimalField, StatusChip } from "../../../shared/ui/index.js";
import type { AllocationAmounts, FormErrors } from "../model/form.js";
import { allocationKey } from "../model/form.js";

export interface AllocationGridProps {
  items: readonly OpenItem[];
  amounts: AllocationAmounts;
  onChange: (key: string, amount: string) => void;
  errors: FormErrors;
  disabled?: boolean | undefined;
  /** Prefix of the Allocate inputs' ids, so the page can move focus into the grid. */
  idBase: string;
  /** `A` in an Allocate cell runs this (the keyboard shortcut of the "Allocate oldest first" button). */
  onAllocateOldest?: (() => void) | undefined;
  /** Always lay each row out as a stacked card (a narrow container such as a drawer), whatever the viewport. */
  stacked?: boolean | undefined;
}

const COLUMNS =
  "xl:grid-cols-[minmax(7rem,1.4fr)_6rem_8rem_7.5rem_7.5rem_7rem_9rem]";
const cellId = (idBase: string, row: number): string =>
  `${idBase}-alloc-${row}`;

/**
 * The bill-wise allocation grid (T-1611 D4): one row per open item, oldest first as the server sends them. Number, date, due date with
 * overdue days, original amount, balance, what other drafts already hold ("pending elsewhere", muted) and the Allocate input. Enter
 * moves down the Allocate column; `A` allocates oldest first. Rows stack as cards on a narrow screen.
 */
export function AllocationGrid({
  items,
  amounts,
  onChange,
  errors,
  disabled,
  idBase,
  onAllocateOldest,
  stacked = false,
}: AllocationGridProps) {
  /** A wide-viewport (`xl`) class applies only when rows are not forced to stack. */
  const wide = (cls: string): string => (stacked ? "" : cls);
  const { t } = useBankingTranslation();
  const fieldError = useFieldErrorText();

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>, row: number) {
    const target = event.target as HTMLElement;
    if (target.tagName !== "INPUT") return;
    if (
      (event.key === "a" || event.key === "A") &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      onAllocateOldest
    ) {
      event.preventDefault();
      onAllocateOldest();
      return;
    }
    if (
      event.key !== "Enter" ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    const next =
      document.getElementById(cellId(idBase, row + 1)) ??
      document.getElementById(cellId(idBase, row));
    next?.focus();
    if (next instanceof HTMLInputElement) next.select();
  }

  return (
    <div
      role="table"
      aria-label={t("banking:allocation.label")}
      className="flex flex-col overflow-hidden rounded-md border border-border"
    >
      <div
        role="row"
        className={`hidden gap-2 border-b border-border bg-surface-muted px-3 py-2 text-xs font-medium uppercase tracking-wide text-text-muted ${wide("xl:grid")} ${wide(COLUMNS)}`}
      >
        <span role="columnheader">{t("banking:allocation.col.document")}</span>
        <span role="columnheader">{t("banking:allocation.col.date")}</span>
        <span role="columnheader">{t("banking:allocation.col.due")}</span>
        <span role="columnheader" className="text-right">
          {t("banking:allocation.col.original")}
        </span>
        <span role="columnheader" className="text-right">
          {t("banking:allocation.col.balance")}
        </span>
        <span role="columnheader" className="text-right">
          {t("banking:allocation.col.pending")}
        </span>
        <span role="columnheader" className="text-right">
          {t("banking:allocation.col.allocate")}
        </span>
      </div>
      {items.map((item, row) => {
        const key = allocationKey(item.targetType, item.targetId);
        const error = fieldError(errors[`alloc.${key}`]);
        const pending = isPositiveMoney(item.pendingAllocated);
        return (
          <div
            key={key}
            role="row"
            onKeyDown={(e) => onKeyDown(e, row)}
            className={`grid grid-cols-2 gap-x-2 gap-y-1 border-b border-border px-3 py-2 last:border-b-0 hover:bg-surface-muted ${wide("xl:items-start")} ${wide(COLUMNS)}`}
          >
            <div
              role="cell"
              className={`col-span-2 flex flex-wrap items-center gap-1.5 ${wide("xl:col-span-1")}`}
            >
              <span className="font-medium tabular-nums text-text">
                {item.number}
              </span>
              {item.effect === "refund" ? (
                <StatusChip tone="info" dot={false}>
                  {enumLabel(t, "bankingAllocationEffect", "refund")}
                </StatusChip>
              ) : null}
            </div>
            <div role="cell" className="flex flex-col text-sm">
              <span className={`text-xs text-text-muted ${wide("xl:sr-only")}`}>
                {t("banking:allocation.col.date")}
              </span>
              <span className="tabular-nums">{formatDate(item.date)}</span>
            </div>
            <div role="cell" className="flex flex-col text-sm">
              <span className={`text-xs text-text-muted ${wide("xl:sr-only")}`}>
                {t("banking:allocation.col.due")}
              </span>
              {item.dueDate ? (
                <span className="tabular-nums">
                  {formatDate(item.dueDate)}
                  {item.overdueDays > 0 ? (
                    <span className="block text-xs text-danger">
                      {t("banking:allocation.overdue", {
                        count: item.overdueDays,
                      })}
                    </span>
                  ) : null}
                </span>
              ) : (
                <span className="text-text-muted">—</span>
              )}
            </div>
            <div
              role="cell"
              className={`flex flex-col text-sm ${wide("xl:items-end")}`}
            >
              <span className={`text-xs text-text-muted ${wide("xl:sr-only")}`}>
                {t("banking:allocation.col.original")}
              </span>
              <span className="tabular-nums">
                {formatMoney(item.partyAmount)}
              </span>
            </div>
            <div
              role="cell"
              className={`flex flex-col text-sm ${wide("xl:items-end")}`}
            >
              <span className={`text-xs text-text-muted ${wide("xl:sr-only")}`}>
                {t("banking:allocation.col.balance")}
              </span>
              <span className="font-medium tabular-nums">
                {formatMoney(item.balance)}
              </span>
            </div>
            <div
              role="cell"
              className={`flex flex-col text-sm ${wide("xl:items-end")}`}
            >
              <span className={`text-xs text-text-muted ${wide("xl:sr-only")}`}>
                {t("banking:allocation.col.pending")}
              </span>
              {pending ? (
                <span
                  className="tabular-nums text-text-muted"
                  title={t("banking:allocation.pendingHint")}
                >
                  {formatMoney(item.pendingAllocated)}
                </span>
              ) : (
                <span className="text-text-muted">—</span>
              )}
            </div>
            <div
              role="cell"
              className={`col-span-2 flex flex-col gap-0.5 ${wide("xl:col-span-1")}`}
            >
              <span className={`text-xs text-text-muted ${wide("xl:sr-only")}`}>
                {t("banking:allocation.col.allocate")}
              </span>
              <DecimalField
                id={cellId(idBase, row)}
                value={amounts[key] ?? ""}
                onChange={(v) => onChange(key, v)}
                maxDp={2}
                preview={() => null}
                disabled={disabled ?? false}
                className="h-8 py-1 text-right text-sm"
                aria-label={t("banking:allocation.amountOf", {
                  number: item.number,
                })}
                aria-invalid={Boolean(error)}
              />
              {error ? (
                <span className="text-xs text-danger">{error}</span>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}
