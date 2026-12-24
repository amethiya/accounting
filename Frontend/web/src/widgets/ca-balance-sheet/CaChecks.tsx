import type { CaBalanceSheetResponse } from '@books/shared';

import { useAppTranslation } from '../../shared/i18n/index.js';
import { Alert } from '../../shared/ui/index.js';

/** What a CA should look at before using the statement; the list is worked out by the server. */
export function CaChecks({ checks }: { checks: CaBalanceSheetResponse['checks'] }) {
  const { t } = useAppTranslation('reports');
  return (
    <Alert
      tone={checks.length > 0 ? 'warning' : 'info'}
      title={t(checks.length > 0 ? 'caFormat.checks.title' : 'caFormat.checks.none')}
      description={
        checks.length > 0 ? (
          <ul className="list-disc space-y-1 pl-5">
            {checks.map((c) => {
              const about = c.heads.length > 0 ? c.heads.map((h) => t(`caFormat.head.${h}`)) : c.names;
              const more = c.count - c.names.length;
              return (
                <li key={c.code}>
                  {t(`caFormat.check.${c.code}`)}
                  {about.length > 0 ? ` (${about.join(', ')}${more > 0 ? t('caFormat.checks.more', { count: more }) : ''})` : ''}
                </li>
              );
            })}
          </ul>
        ) : undefined
      }
    />
  );
}
