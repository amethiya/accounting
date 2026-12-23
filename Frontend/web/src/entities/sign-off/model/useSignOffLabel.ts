import { periodLabel } from '@books/shared';
import type { SignOffKind } from '@books/shared';
import { useCallback } from 'react';

import { useAppTranslation } from '../../../shared/i18n/index.js';

/** "2025-26" for a year that starts in April, "2025" for one that starts in January. */
export function yearLabel(dateFrom: string, dateTo: string): string {
  const [from, to] = [dateFrom.slice(0, 4), dateTo.slice(0, 4)];
  return from === to ? from : `${from}-${to.slice(2)}`;
}

/** "Accounts of 2025-26" or "GSTR-3B, Nov 2026". */
export function useSignOffLabel() {
  const { t, i18n } = useAppTranslation('signOff');
  return useCallback(
    (s: { kind: SignOffKind; period: string; dateFrom: string; dateTo: string }): string =>
      t(`subject.${s.kind}`, { period: s.kind === 'year_accounts' ? yearLabel(s.dateFrom, s.dateTo) : periodLabel(s.period, i18n.language) }),
    [t, i18n.language],
  );
}
