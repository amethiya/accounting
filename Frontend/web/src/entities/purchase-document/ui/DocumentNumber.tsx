import { usePurchaseTranslation } from '../../../shared/i18n/index.js';

/**
 * The document's number, or a muted "Draft" while it has none; a bill under review reads "Numbered on approval"
 * (the number is allocated on posting or when the reviewer approves).
 */
export function DocumentNumber({ number, underReview, className }: { number: string | null; underReview?: boolean | undefined; className?: string | undefined }) {
  const { t } = usePurchaseTranslation();
  return number ? (
    <span className={`whitespace-nowrap font-medium tabular-nums ${className ?? ''}`}>{number}</span>
  ) : (
    <span className={`text-text-muted ${className ?? ''}`}>{underReview ? t('purchase:list.numberedOnApproval') : t('purchase:list.draft')}</span>
  );
}
