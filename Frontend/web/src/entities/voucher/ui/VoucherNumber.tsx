import { useAccountingTranslation } from '../../../shared/i18n/index.js';

/** A voucher's number, or "Draft" while it has none (a number is assigned at posting, gaplessly). */
export function VoucherNumber({ number }: { number: string | null }) {
  const { t } = useAccountingTranslation();
  if (number) return <span className="whitespace-nowrap font-medium tabular-nums">{number}</span>;
  return <span className="text-text-muted italic">{t('accounting:voucher.noNumber')}</span>;
}
