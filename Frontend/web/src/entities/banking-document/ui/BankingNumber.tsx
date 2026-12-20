import { useBankingTranslation } from "../../../shared/i18n/index.js";

/**
 * The document's number, or a muted "Draft" while it has none; one under review reads "Numbered on approval"
 * (the number is allocated on posting or when the reviewer approves, T-1611 D2).
 */
export function BankingNumber({
  number,
  underReview,
  className,
}: {
  number: string | null;
  underReview?: boolean | undefined;
  className?: string | undefined;
}) {
  const { t } = useBankingTranslation();
  return number ? (
    <span
      className={`whitespace-nowrap font-medium tabular-nums ${className ?? ""}`}
    >
      {number}
    </span>
  ) : (
    <span className={`text-text-muted ${className ?? ""}`}>
      {underReview
        ? t("banking:list.numberedOnApproval")
        : t("banking:list.draft")}
    </span>
  );
}
