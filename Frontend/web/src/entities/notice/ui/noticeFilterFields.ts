import { noticeTax } from '@books/shared';

import type { NoticesT } from '../../../shared/i18n/index.js';
import type { FilterField } from '../../../shared/ui/index.js';

type Show = 'late' | 'soon' | 'replied' | 'closed' | 'all';

/** Which notices to list, and for which tax. With nothing picked, the open ones of every tax. */
export function noticeFilterFields(t: NoticesT, shows: readonly Show[]): FilterField[] {
  return [
    {
      type: 'select',
      name: 'show',
      label: t('notices:show.label'),
      placeholder: t('notices:show.open'),
      options: shows.map((v) => ({ value: v, label: t(`notices:show.${v}`) })),
    },
    {
      type: 'select',
      name: 'tax',
      label: t('notices:field.tax'),
      placeholder: t('notices:tax.all'),
      options: noticeTax.options.map((v) => ({ value: v, label: t(`notices:tax.${v}`) })),
    },
  ];
}
