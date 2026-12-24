import { Link } from "react-router-dom";

import { useBankingTranslation } from "../../../shared/i18n/index.js";
import { absMoney, formatMoney, isPositiveMoney } from "../../../shared/lib/money.js";
import { onAccountForPartyPath } from "../model/paths.js";

export interface UnmatchedNoticeProps {
  partyId: string;
  /**
   * `unallocatedFromOtherSources` of the party's open items: party-ledger movement from outside Banking, debit positive, so a
   * negative figure is money received and a positive one money paid. Nothing renders when it is zero.
   */
  amount: string | undefined;
  /** Whether the viewer may open Banking (`banking.view`); without it the sentence stays but has no link. */
  canOpen: boolean;
  className?: string | undefined;
}

const LINK_CLASS =
  "font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** "₹X received outside Banking isn't matched yet. Match it" (T-4213 D4/D5): a quiet line, never a warning. */
export function UnmatchedNotice({
  partyId,
  amount,
  canOpen,
  className,
}: UnmatchedNoticeProps) {
  const { t } = useBankingTranslation();
  if (!amount) return null;
  const size = absMoney(amount);
  if (!isPositiveMoney(size)) return null;
  const side = amount.startsWith("-") ? "received" : "paid";
  return (
    <p
      className={`text-sm text-text-muted ${className ?? ""}`}
      data-testid="unmatched-notice"
    >
      {t(`banking:onAccount.notice.${side}`, { amount: formatMoney(size) })}{" "}
      {canOpen ? (
        <Link to={onAccountForPartyPath(partyId)} className={LINK_CLASS}>
          {t("banking:onAccount.matchIt")}
        </Link>
      ) : null}
    </p>
  );
}
