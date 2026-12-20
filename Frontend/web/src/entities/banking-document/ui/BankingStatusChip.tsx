import type { BankingDocStatus, ReviewHeadView } from "@books/shared";

import {
  enumLabel,
  useBankingTranslation,
} from "../../../shared/i18n/index.js";
import { statusTone } from "../../../shared/lib/status-tone.js";
import { StatusChip } from "../../../shared/ui/index.js";
import type { StatusChipSize } from "../../../shared/ui/index.js";
import { bankingDisplayStatus } from "../model/displayStatus.js";

/** Draft, Pending review, Returned, Posted, Bounced, Cancelled or Discarded: the word plus a tone, never colour alone. */
export function BankingStatusChip({
  status,
  review,
  size,
}: {
  status: BankingDocStatus;
  review: Pick<ReviewHeadView, "state"> | null;
  size?: StatusChipSize;
}) {
  const { t } = useBankingTranslation();
  const shown = bankingDisplayStatus(status, review);
  return (
    <StatusChip tone={statusTone("banking", shown)} {...(size ? { size } : {})}>
      {enumLabel(t, "bankingDocStatus", shown)}
    </StatusChip>
  );
}
