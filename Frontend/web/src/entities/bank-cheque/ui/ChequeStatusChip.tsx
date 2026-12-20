import type { ChequeRegisterStatus } from "@books/shared";

import {
  enumLabel,
  useBankingTranslation,
} from "../../../shared/i18n/index.js";
import { statusTone } from "../../../shared/lib/status-tone.js";
import { StatusChip } from "../../../shared/ui/index.js";
import type { StatusChipSize } from "../../../shared/ui/index.js";

/** The register status as a dot, a word and a tone (design system section 7), never colour alone: post-dated warning, presented info, cleared success, bounced danger. */
export function ChequeStatusChip({
  status,
  size,
}: {
  status: ChequeRegisterStatus;
  size?: StatusChipSize;
}) {
  const { t } = useBankingTranslation();
  return (
    <StatusChip tone={statusTone("cheque", status)} {...(size ? { size } : {})}>
      {enumLabel(t, "chequeRegisterStatus", status)}
    </StatusChip>
  );
}
