import type { ReconMatch } from "@books/shared";

import {
  enumLabel,
  useBankingTranslation,
} from "../../../shared/i18n/index.js";
import { Badge } from "../../../shared/ui/index.js";
import type { BadgeTone } from "../../../shared/ui/index.js";

const TONE: Record<ReconMatch["method"], BadgeTone> = {
  auto: "info",
  manual: "neutral",
  manual_date: "neutral",
  statement_posting: "success",
};

/** How a match was made: a word and a tone, never colour alone (T-1614 D2). */
export function ReconMethodChip({ method }: { method: ReconMatch["method"] }) {
  const { t } = useBankingTranslation();
  return (
    <Badge variant={TONE[method]}>
      {enumLabel(t, "reconMatchMethod", method)}
    </Badge>
  );
}
