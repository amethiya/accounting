import { Link } from 'react-router-dom';

import { useMastersTranslation } from '../../../shared/i18n/index.js';

/**
 * "View statement" for one ledger (T-0806 D4): a link to its running-balance statement. Callers
 * render it only when `reports.view` is held; the click does not open the row's edit panel.
 */
export function ViewStatementLink({ ledgerId, ledgerName }: { ledgerId: string; ledgerName: string }) {
  const { t } = useMastersTranslation();
  return (
    <Link
      to={`/accounting/ledgers/${ledgerId}`}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
      aria-label={t('masters:ledger.list.viewStatementFor', { name: ledgerName })}
      className="font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {t('masters:ledger.list.viewStatement')}
    </Link>
  );
}
