import { useSalesTranslation } from '../../../shared/i18n/index.js';

/** The document's number, or a muted "Draft" while it has none (the number is allocated on posting or on submit). */
export function DocumentNumber({ number, className }: { number: string | null; className?: string | undefined }) {
  const { t } = useSalesTranslation();
  return number ? (
    <span className={`whitespace-nowrap font-medium tabular-nums ${className ?? ''}`}>{number}</span>
  ) : (
    <span className={`text-text-muted ${className ?? ''}`}>{t('sales:list.draft')}</span>
  );
}
