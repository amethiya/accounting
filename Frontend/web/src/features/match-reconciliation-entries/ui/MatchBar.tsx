import { CalendarCheck, Link2 } from "lucide-react";
import { useState } from "react";

import { SetBankDateDialog } from "./SetBankDateDialog.js";
import { useBankingTranslation } from "../../../shared/i18n/index.js";
import { formatMoney } from "../../../shared/lib/money.js";
import { Alert, Button } from "../../../shared/ui/index.js";
import type { MatchSelection } from "../model/useMatchSelection.js";

/**
 * The sticky footer of the two lists (T-1614 D4): the sum of the ticked book entries, of the ticked bank lines and the gap. Match is
 * enabled when the sums are equal and both sides have an entry; with only book entries ticked, "Set bank date" offers the bank-date
 * match. Hidden by the caller when nothing is ticked and for callers without the reconcile permissions.
 */
export function MatchBar({
  selection,
  onClear,
}: {
  selection: MatchSelection;
  onClear: () => void;
}) {
  const { t } = useBankingTranslation();
  const [dateOpen, setDateOpen] = useState(false);
  const balanced = selection.gap.replace(/[-0.]/g, "") === "";
  return (
    <div
      role="region"
      aria-label={t("banking:reconciliation.bar.label")}
      className="sticky bottom-0 z-10 flex flex-col gap-2 rounded-md border border-border bg-surface-elevated p-3 shadow-lg"
    >
      {selection.error ? <Alert tone="danger" title={selection.error} /> : null}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          <div className="flex gap-1.5">
            <dt className="text-text-muted">{t("banking:reconciliation.bar.books", { count: selection.books.length })}</dt>
            <dd className="font-medium tabular-nums">{formatMoney(selection.bookTotal)}</dd>
          </div>
          <div className="flex gap-1.5">
            <dt className="text-text-muted">{t("banking:reconciliation.bar.bank", { count: selection.lines.length })}</dt>
            <dd className="font-medium tabular-nums">{formatMoney(selection.lineTotal)}</dd>
          </div>
          <div className="flex gap-1.5">
            <dt className="text-text-muted">{t("banking:reconciliation.bar.gap")}</dt>
            <dd
              className={`font-medium tabular-nums ${balanced ? "text-success" : "text-danger"}`}
            >
              {formatMoney(selection.gap)}
            </dd>
          </div>
        </dl>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button type="button" variant="ghost" onClick={onClear} disabled={selection.busy}>
            {t("banking:reconciliation.bar.clear")}
          </Button>
          {selection.canSetDate ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => setDateOpen(true)}
              disabled={selection.busy}
            >
              <CalendarCheck className="h-4 w-4" aria-hidden="true" />
              {t("banking:reconciliation.bar.setDate")}
            </Button>
          ) : null}
          <Button
            type="button"
            loading={selection.busy}
            disabled={!selection.canMatch}
            onClick={() => void selection.match()}
            title={selection.canMatch ? undefined : t("banking:reconciliation.bar.matchHint")}
          >
            <Link2 className="h-4 w-4" aria-hidden="true" />
            {t("banking:reconciliation.bar.match")}
          </Button>
        </div>
      </div>
      <SetBankDateDialog
        open={dateOpen}
        onOpenChange={setDateOpen}
        count={selection.books.length}
        minDate={selection.minBankDate}
        busy={selection.busy}
        error={selection.error}
        onConfirm={selection.setBankDate}
      />
    </div>
  );
}
