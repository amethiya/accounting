import { gstPeriod, periodLabel } from '@books/shared';
import type { NotificationView } from '@books/shared';

import { alertText } from '../../shared/i18n';
import type { Language } from '../../shared/i18n';
import { formatDate } from '../../shared/lib/dates';

const RETURN_NAME = { gstr1: 'GSTR-1', gstr3b: 'GSTR-3B' } as const;

/** "Nov 2026", "Jul-Sep 2026", or a financial year as it is. */
export const periodText = (period: string, language: Language): string => (gstPeriod.safeParse(period).success ? periodLabel(period, language) : period);

/** The alert as one sentence in the reader's language. */
export function alertSentence(alert: Pick<NotificationView, 'kind' | 'params'>, language: Language): string {
  const p = alert.params;
  const period = p.period ? periodText(p.period, language) : '';
  const document = p.documentType ? (alertText(`document.${p.documentType}`) ?? alertText('document.other')) : '';
  const words = {
    document: [document, p.number].filter(Boolean).join(' '),
    party: p.party ?? '',
    ref: p.ref ?? '',
    title: p.title ?? '',
    count: p.count ?? 0,
    period,
    figures: p.returnType ? `${RETURN_NAME[p.returnType]}, ${period}` : (alertText('yearAccounts', { period: p.period ?? '' }) ?? ''),
    paper: p.paperKind ? (alertText(`paper.${p.paperKind}`) ?? '') : '',
    returnType: p.returnType ? RETURN_NAME[p.returnType] : '',
    dueOn: p.dueOn ? formatDate(p.dueOn) : '',
  };
  return alertText(`text.${alert.kind}`, words) ?? '';
}
