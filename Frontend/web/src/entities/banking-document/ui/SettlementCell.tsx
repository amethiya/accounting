import type { SettlementView } from "@books/shared";

import { SettlementStatusChip } from "./SettlementStatusChip.js";
import { useBankingTranslation } from "../../../shared/i18n/index.js";
import { absMoney, formatMoney } from "../../../shared/lib/money.js";

/** The list's Payment cell: the status chip, and what is still due (or in credit) when the document is partly paid or in credit. Blank without a reading. */
export function SettlementCell({ view }: { view: SettlementView | undefined }) {
  const { t } = useBankingTranslation();
  if (!view) return null;
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <SettlementStatusChip status={view.status} />
      {view.status === "partly_paid" ? (
        <span className="text-xs tabular-nums text-text-muted">
          {t("banking:payments.dueBalance", {
            amount: formatMoney(view.balance),
          })}
        </span>
      ) : null}
      {view.status === "credit" ? (
        <span className="text-xs tabular-nums text-text-muted">
          {t("banking:payments.creditBalance", {
            amount: formatMoney(absMoney(view.balance)),
          })}
        </span>
      ) : null}
    </span>
  );
}
