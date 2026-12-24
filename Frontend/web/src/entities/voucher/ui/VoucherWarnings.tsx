import type { VoucherWriteView } from '@books/shared';

import { useAccountingTranslation } from '../../../shared/i18n/index.js';
import { Alert } from '../../../shared/ui/index.js';
import { warningText } from '../model/warnings.js';

/** The server's non-blocking warnings after a save (`JOURNAL_TOUCHES_CASH_BANK`, `DATE_IN_FUTURE`). Renders nothing when there are none. */
export function VoucherWarnings({ warnings }: { warnings: VoucherWriteView['warnings'] }) {
  const { t } = useAccountingTranslation();
  if (warnings.length === 0) return null;
  return (
    <Alert
      tone="warning"
      title={t('accounting:warning.title', { count: warnings.length })}
      description={
        <span className="flex flex-col gap-0.5">
          {warnings.map((w) => (
            <span key={w.code}>{warningText(t, w)}</span>
          ))}
        </span>
      }
    />
  );
}
