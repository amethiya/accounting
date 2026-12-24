import type { SignOffStatus, SignOffView } from '@books/shared';

import { signOffText } from '../../shared/i18n';
import type { Language } from '../../shared/i18n';
import type { Tone } from '../../shared/ui';
import { periodText } from '../alerts/sentence';

export const signOffTone: Record<SignOffStatus, Tone> = { waiting: 'info', approved: 'success', changes_asked: 'warning', cancelled: 'neutral', outdated: 'warning' };
/** "2025-26", or "2025" for a year that runs from January. */
const yearText = (from: string, to: string): string => (from.slice(0, 4) === to.slice(0, 4) ? from.slice(0, 4) : `${from.slice(0, 4)}-${to.slice(2, 4)}`);
export const signOffTitle = (s: Pick<SignOffView, 'kind' | 'period' | 'dateFrom' | 'dateTo'>, language: Language): string =>
  signOffText('subject', s.kind, { period: s.kind === 'year_accounts' ? yearText(s.dateFrom, s.dateTo) : periodText(s.period, language) });
