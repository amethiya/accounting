import type { StockWarning } from '@books/shared';

import { useInventoryTranslation } from '../../../shared/i18n/index.js';
import { Alert } from '../../../shared/ui/index.js';
import { stockWarningText } from '../model/warningText.js';
import type { WarningNames } from '../model/warningText.js';

export interface StockWarningsProps {
  warnings: readonly StockWarning[];
  names?: WarningNames | undefined;
  title?: string | undefined;
}

/** The server's non-blocking warnings on a stock document (negative stock, future date). Renders nothing when there are none. */
export function StockWarnings({ warnings, names, title }: StockWarningsProps) {
  const { t } = useInventoryTranslation();
  if (warnings.length === 0) return null;
  return (
    <Alert
      tone="warning"
      title={title ?? t('inventory:warning.title', { count: warnings.length })}
      description={
        <span className="flex flex-col gap-0.5">
          {warnings.map((w, i) => (
            <span key={`${w.code}-${i}`}>{stockWarningText(w, names)}</span>
          ))}
        </span>
      }
    />
  );
}
