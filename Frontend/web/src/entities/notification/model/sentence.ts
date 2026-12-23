import type { NotificationView } from '@books/shared';
import type { TFunction } from 'i18next';

import { formatDate } from '../../../shared/lib/dates.js';

const RETURN_NAME = { gstr1: 'GSTR-1', gstr3b: 'GSTR-3B' } as const;

/** The alert as one sentence in the reader's language. Word order is the translator's; only values are filled in here. */
export function notificationSentence(t: TFunction<'notifications'>, alert: Pick<NotificationView, 'kind' | 'params'>): string {
  const p = alert.params;
  const document = p.documentType ? (t(`document.${p.documentType}` as never, { defaultValue: t('document.other') }) as string) : '';
  return t(`text.${alert.kind}` as never, {
    document: [document, p.number].filter(Boolean).join(' '),
    party: p.party ?? '',
    ref: p.ref ?? '',
    title: p.title ?? '',
    count: p.count ?? 0,
    returnType: p.returnType ? RETURN_NAME[p.returnType] : '',
    dueOn: p.dueOn ? formatDate(p.dueOn) : '',
  }) as string;
}
