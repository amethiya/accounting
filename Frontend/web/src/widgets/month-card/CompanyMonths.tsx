import type { PortalUploadKind } from '@books/shared';
import { CalendarCheck2, Settings2 } from 'lucide-react';
import { useState } from 'react';

import { MonthCard } from './MonthCard.js';
import { useMonths } from '../../entities/customer-paper/index.js';
import { CompanyMonthListDialog } from '../../features/month-list/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { ApiErrorState, Button, CardSkeleton, EmptyState } from '../../shared/ui/index.js';

/** Every month one customer is asked about, newest first, for the customer and for the accountant alike. */
export function CompanyMonths({ companyId, onSend }: { companyId: string; onSend?: ((kind: PortalUploadKind, period: string) => void) | undefined }) {
  const { t } = useAppTranslation('portal');
  const query = useMonths(companyId);
  const [changing, setChanging] = useState(false);
  const data = query.data;
  if (query.isPending) return <CardSkeleton className="h-72" />;
  if (!data) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('months.what')} />;
  return (
    <>
      {data.can.changeList && data.list ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface px-4 py-3">
          <p className="text-sm text-text">{t(`months.listIs.${data.on || data.list.mode === 'off' ? data.list.mode : 'none'}`)}</p>
          <Button type="button" variant="outline" size="sm" onClick={() => setChanging(true)}>
            <Settings2 aria-hidden="true" className="h-4 w-4" />
            {t('months.change')}
          </Button>
        </div>
      ) : null}
      {data.months.length === 0 ? (
        <EmptyState icon={CalendarCheck2} title={t('months.empty')} description={t(data.can.changeList ? 'months.emptyHint.accountant' : 'months.emptyHint.customer')} />
      ) : (
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
          {data.months.map((month) => (
            <MonthCard key={month.period} companyId={companyId} month={month} can={data.can} onSend={onSend} />
          ))}
        </div>
      )}
      {data.list ? <CompanyMonthListDialog companyId={companyId} list={data.list} open={changing} onClose={() => setChanging(false)} /> : null}
    </>
  );
}
