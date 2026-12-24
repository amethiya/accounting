import type { NoticeView } from '@books/shared';

import { NoticeChip } from './NoticeChip.js';
import type { NoticesT } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { col } from '../../../shared/ui/index.js';

/** The columns a notice shows in every list. */
export function noticeColumns<T extends NoticeView>(t: NoticesT) {
  return [
    col<T>(
      'subject',
      t('notices:field.subject'),
      (r) => (
        <div className="flex flex-col">
          <span className="font-medium">{r.subject}</span>
          <span className="text-sm text-text-muted">{r.reference ?? r.code}</span>
        </div>
      ),
      { mobile: 'title' },
    ),
    col<T>('tax', t('notices:field.tax'), (r) => t(`notices:tax.${r.tax}`), {
      mobile: 'subtitle',
    }),
    col<T>('receivedOn', t('notices:field.receivedOn'), (r) => formatDate(r.receivedOn), { kind: 'date' }),
    col<T>('replyBy', t('notices:field.replyBy'), (r) => <span className="font-medium">{formatDate(r.replyBy)}</span>, { kind: 'date' }),
    col<T>('left', t('notices:field.left'), (r) => <NoticeChip notice={r} />, {
      kind: 'status',
    }),
    col<T>('demand', t('notices:field.demand'), (r) => (r.demand === null ? '—' : formatMoney(r.demand)), { kind: 'money' }),
    col<T>('handler', t('notices:field.handler'), (r) => r.handler?.name ?? t('notices:nobody')),
    col<T>('files', t('notices:field.files'), (r) => String(r.fileCount), {
      kind: 'number',
    }),
  ];
}
