import { gstPeriod, periodLabel } from '@books/shared';
import type { NotificationView } from '@books/shared';
import type { TFunction } from 'i18next';

import { currentLanguage } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';

const RETURN_NAME = { gstr1: 'GSTR-1', gstr3b: 'GSTR-3B' } as const;

/** "Nov 2026", "Jul-Sep 2026", or a financial year as it is. */
const periodText = (period: string | undefined, locale: string): string => (period && gstPeriod.safeParse(period).success ? periodLabel(period, locale) : (period ?? ''));

/** The alert as one sentence in the reader's language. Word order is the translator's; only values are filled in here. */
export function notificationSentence(t: TFunction<'notifications'>, alert: Pick<NotificationView, 'kind' | 'params'>): string {
  const p = alert.params;
  const locale = currentLanguage();
  const document = p.documentType ? (t(`document.${p.documentType}` as never, { defaultValue: t('document.other') }) as string) : '';
  return t(`text.${alert.kind}` as never, {
    document: [document, p.number].filter(Boolean).join(' '),
    party: p.party ?? '',
    ref: p.ref ?? '',
    title: p.title ?? '',
    count: p.count ?? 0,
    period: periodText(p.period, locale),
    figures: p.returnType ? `${RETURN_NAME[p.returnType]}, ${periodText(p.period, locale)}` : t('yearAccounts', { period: p.period ?? '' }),
    paper: p.paperKind ? t(`paper.${p.paperKind}`) : '',
    returnType: p.returnType ? RETURN_NAME[p.returnType] : '',
    dueOn: p.dueOn ? formatDate(p.dueOn) : '',
  }) as string;
}
