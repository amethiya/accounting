import type { ChequeRegisterStatus } from "@books/shared";

import type { StatusChipTone } from "../../../shared/ui/index.js";

/** Semantic tones (T-1613 D7, T-4010 D2): warning for post-dated and due, info for pending and presented, success cleared, danger bounced, neutral cancelled. Kept in step with `statusTone('cheque', …)`. */
export const CHEQUE_STATUS_TONE: Record<ChequeRegisterStatus, StatusChipTone> =
  {
    post_dated: "warning",
    due: "warning",
    pending: "info",
    presented: "info",
    cleared: "success",
    bounced: "danger",
    cancelled: "neutral",
  };
