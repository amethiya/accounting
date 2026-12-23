import { noticeTax } from '@books/shared';

import type { UseListQueryParamsResult } from '../../../shared/hooks/useListQueryParams.js';
import { useNoticesTranslation } from '../../../shared/i18n/index.js';
import { Select } from '../../../shared/ui/index.js';

type Show = 'open' | 'late' | 'soon' | 'replied' | 'closed' | 'all';

/** Which notices to list, and for which tax. Both live in the page's address. */
export function NoticeFilters({ list, shows }: { list: UseListQueryParamsResult; shows: readonly Show[] }) {
  const { t } = useNoticesTranslation();
  return (
    <>
      <Select
        className="w-48"
        aria-label={t('notices:show.label')}
        options={shows.map((v) => ({
          value: v,
          label: t(`notices:show.${v}`),
        }))}
        value={list.filters.show ?? 'open'}
        onValueChange={(v) => list.setFilter('show', v === 'open' ? null : v)}
      />
      <Select
        className="w-40"
        aria-label={t('notices:field.tax')}
        options={(['all', ...noticeTax.options] as const).map((v) => ({
          value: v,
          label: t(`notices:tax.${v}`),
        }))}
        value={list.filters.tax ?? 'all'}
        onValueChange={(v) => list.setFilter('tax', v === 'all' ? null : v)}
      />
    </>
  );
}
