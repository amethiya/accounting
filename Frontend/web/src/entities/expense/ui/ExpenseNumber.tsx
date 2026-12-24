import { useExpensesTranslation } from '../../../shared/i18n/index.js';

/**
 * The expense's number, or a muted "Draft" while it has none; an expense under review reads "Numbered on approval"
 * (the number is allocated on posting or when the reviewer approves).
 */
export function ExpenseNumber({ number, underReview, className }: { number: string | null; underReview?: boolean | undefined; className?: string | undefined }) {
  const { t } = useExpensesTranslation();
  return number ? (
    <span className={`font-medium tabular-nums ${className ?? ''}`}>{number}</span>
  ) : (
    <span className={`text-text-muted ${className ?? ''}`}>{underReview ? t('expenses:list.numberedOnApproval') : t('expenses:list.draft')}</span>
  );
}
