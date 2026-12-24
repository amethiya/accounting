import type { BookEntry, StatementLine, VoucherType } from "@books/shared";
import type { ReactNode } from "react";

import {
  ReconAmount,
  isMoneyOut,
} from "../../../entities/recon-match/index.js";
import {
  enumLabel,
  useBankingTranslation,
} from "../../../shared/i18n/index.js";
import { formatDate } from "../../../shared/lib/dates.js";
import { Checkbox } from "../../../shared/ui/index.js";

const ROW =
  "grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-0.5 border-b border-border px-4 py-3 text-sm last:border-b-0 hover:bg-surface-muted";

/** The In / Out amount of a row: one visible figure, labelled by direction so it never relies on colour alone. */
function Figure({ amount }: { amount: string }) {
  const { t } = useBankingTranslation();
  const out = isMoneyOut(amount);
  return (
    <span className="flex flex-col items-end">
      <ReconAmount amount={amount} column={out ? "out" : "in"} />
      <span className="text-[0.6875rem] text-text-muted">
        {out
          ? t("banking:reconciliation.col.out")
          : t("banking:reconciliation.col.in")}
      </span>
    </span>
  );
}

function Box({
  checked,
  onChange,
  label,
  selectable,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  selectable: boolean;
}): ReactNode {
  return selectable ? (
    <Checkbox
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      aria-label={label}
    />
  ) : (
    <span className="w-4" aria-hidden="true" />
  );
}

/** A book entry: date, number and type, narration, cheque or reference, amount. */
export function BookRow({
  entry,
  selected,
  selectable,
  onToggle,
}: {
  entry: BookEntry;
  selected: boolean;
  selectable: boolean;
  onToggle: (next: boolean) => void;
}) {
  const { t } = useBankingTranslation();
  const ref = entry.chequeNumber
    ? t("banking:reconciliation.chequeRef", { number: entry.chequeNumber })
    : (entry.instrumentReference ?? entry.reference);
  return (
    <li
      className={`${ROW} ${selected ? "bg-primary-subtle hover:bg-primary-subtle" : ""}`}
    >
      <Box
        checked={selected}
        onChange={onToggle}
        selectable={selectable}
        label={t("banking:reconciliation.selectBook", { number: entry.number })}
      />
      <div className="flex min-w-0 flex-col">
        <span className="flex flex-wrap items-baseline gap-x-2">
          <span className="whitespace-nowrap font-medium tabular-nums">
            {entry.number}
          </span>
          <span className="text-xs tabular-nums text-text-muted">
            {formatDate(entry.date)}
          </span>
          <span className="text-xs text-text-muted">
            {enumLabel(t, "voucherType", entry.type as VoucherType)}
          </span>
        </span>
        <span className="truncate text-text-muted">
          {entry.narration ?? ""}
        </span>
        {ref ? (
          <span className="truncate text-xs text-text-muted">{ref}</span>
        ) : null}
      </div>
      <Figure amount={entry.amount} />
    </li>
  );
}

/** A bank statement line: date, narration, reference, amount, and the row action (Create entry). */
export function LineRow({
  line,
  selected,
  selectable,
  onToggle,
  action,
}: {
  line: StatementLine;
  selected: boolean;
  selectable: boolean;
  onToggle: (next: boolean) => void;
  action?: ReactNode;
}) {
  const { t } = useBankingTranslation();
  return (
    <li
      className={`${ROW} ${selected ? "bg-primary-subtle hover:bg-primary-subtle" : ""}`}
    >
      <Box
        checked={selected}
        onChange={onToggle}
        selectable={selectable}
        label={t("banking:reconciliation.selectLine", {
          date: formatDate(line.date),
        })}
      />
      <div className="flex min-w-0 flex-col">
        <span className="text-xs tabular-nums text-text-muted">
          {formatDate(line.date)}
        </span>
        <span className="break-words">{line.narration ?? "—"}</span>
        {line.reference ? (
          <span className="truncate text-xs text-text-muted">
            {line.reference}
          </span>
        ) : null}
        {action ? <span className="mt-1">{action}</span> : null}
      </div>
      <Figure amount={line.amount} />
    </li>
  );
}
