import type { BankingInstrument } from "@books/shared";

import {
  enumLabel,
  useBankingTranslation,
} from "../../../shared/i18n/index.js";
import { StatusChip } from "../../../shared/ui/index.js";

/** Cash, Cheque, Bank transfer, UPI, Card or Other. */
export function InstrumentChip({ value }: { value: BankingInstrument }) {
  const { t } = useBankingTranslation();
  return (
    <StatusChip tone="neutral" dot={false}>
      {enumLabel(t, "bankingInstrument", value)}
    </StatusChip>
  );
}
