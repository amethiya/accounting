import { useBankingTranslation } from "../../../shared/i18n/index.js";
import { StatusChip } from "../../../shared/ui/index.js";

/** "Advance — no GST" on a receipt with an amount left on account (T-1611 D2): the `warning` tone, with the plain-language note as its tooltip. */
export function AdvanceBadge() {
  const { t } = useBankingTranslation();
  return (
    <StatusChip tone="warning" dot={false} title={t("banking:advance.tooltip")}>
      {t("banking:advance.label")}
    </StatusChip>
  );
}
