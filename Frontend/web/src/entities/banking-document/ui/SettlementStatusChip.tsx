import type { SettlementStatus } from "@books/shared";

import {
  enumLabel,
  useBankingTranslation,
} from "../../../shared/i18n/index.js";
import { statusTone } from "../../../shared/lib/status-tone.js";
import { StatusChip } from "../../../shared/ui/index.js";
import type { StatusChipSize } from "../../../shared/ui/index.js";

/** Unpaid, Partly paid, Paid or Credit: where the settled document stands now. */
export function SettlementStatusChip({
  status,
  size,
}: {
  status: SettlementStatus;
  size?: StatusChipSize;
}) {
  const { t } = useBankingTranslation();
  return (
    <StatusChip
      tone={statusTone("settlement", status)}
      {...(size ? { size } : {})}
    >
      {enumLabel(t, "settlementStatus", status)}
    </StatusChip>
  );
}
