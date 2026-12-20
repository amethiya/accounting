import type { OnAccountOrigin } from "@books/shared";

import { useBankingTranslation } from "../../../shared/i18n/index.js";
import { StatusChip } from "../../../shared/ui/index.js";

const TONE = {
  statement: "info",
  manual: "neutral",
  banking: "success",
} as const satisfies Record<OnAccountOrigin, "info" | "neutral" | "success">;

/** Where the money came from: Bank statement, Manual entry or Banking (T-4213 D1). */
export function OnAccountOriginChip({ origin }: { origin: OnAccountOrigin }) {
  const { t } = useBankingTranslation();
  return (
    <StatusChip tone={TONE[origin]} dot={false}>
      {t(`banking:onAccount.origin.${origin}`)}
    </StatusChip>
  );
}
