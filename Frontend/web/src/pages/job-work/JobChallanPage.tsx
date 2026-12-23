import type { JobChallan } from '@books/shared';
import { useParams } from 'react-router-dom';

import { getJobChallan } from '../../shared/api/job-work.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { stateName, useJobWorkTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney, formatQuantity } from '../../shared/lib/money.js';
import { ApiErrorState, BackLink, LotList, PrintSheet, Skeleton } from '../../shared/ui/index.js';

function Party({ title, party: p }: { title: string; party: JobChallan['from'] }) {
  const { t } = useJobWorkTranslation();
  return (
    <section className="flex flex-col gap-0.5 text-sm text-text">
      <h3 className="text-xs text-text-muted">{title}</h3>
      <p className="font-semibold">{p.name}</p>
      {p.address ? <p>{p.address}</p> : null}
      {p.stateCode ? <p>{`${stateName(t, p.stateCode)} (${p.stateCode})`}</p> : null}
      {p.gstin ? <p>{`${t('jobWork:challan.gstin')} ${p.gstin}`}</p> : null}
    </section>
  );
}

/** `/job-work/challans/:id`: the delivery challan that travels with the goods, to read or print. */
export function JobChallanPage() {
  const { t } = useJobWorkTranslation();
  const { id = '' } = useParams();
  const query = useModuleQuery(['job-work', 'challan', id], (signal) => getJobChallan(id, signal));
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('jobWork:challan.title')} />;
  const c = query.data;
  if (!c) return <Skeleton className="h-64 w-full" />;
  const priced = c.total !== null;
  return (
    <div className="flex flex-col gap-4">
      <BackLink to="/job-work/orders">{t('jobWork:order.back')}</BackLink>
      <PrintSheet>
        <div className="flex flex-col gap-6">
          <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
            <div>
              <h2 className="text-lg font-semibold text-text">{t('jobWork:challan.title')}</h2>
              <p className="text-sm text-text-muted">{t(`jobWork:challan.purpose.${c.side === 'sent' ? 'material' : c.kind === 'deliver' ? 'deliver' : 'return'}`)}</p>
            </div>
            <dl className="grid grid-cols-[auto_auto] gap-x-4 gap-y-1 text-sm text-text">
              <dt className="text-text-muted">{t('jobWork:challan.number')}</dt>
              <dd className="font-semibold">{c.number}</dd>
              <dt className="text-text-muted">{t('jobWork:field.date')}</dt>
              <dd>{formatDate(c.date)}</dd>
              <dt className="text-text-muted">{t('jobWork:field.code')}</dt>
              <dd>{c.orderCode}</dd>
            </dl>
          </header>
          <div className="grid gap-4 sm:grid-cols-2">
            <Party title={t('jobWork:challan.from')} party={c.from} />
            <Party title={t('jobWork:challan.to')} party={c.to} />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-text">
              <thead>
                <tr className="border-b border-border-strong text-left">
                  <th className="py-2 pr-3 font-semibold">{t('common:record.item')}</th>
                  <th className="px-3 py-2 font-semibold">{t('jobWork:challan.hsn')}</th>
                  <th className="px-3 py-2 text-right font-semibold">{t('common:record.quantity')}</th>
                  {priced ? <th className="py-2 pl-3 text-right font-semibold">{t('jobWork:challan.value')}</th> : null}
                </tr>
              </thead>
              <tbody>
                {c.lines.map((l, i) => (
                  <tr key={i} className="border-b border-border align-top">
                    <td className="py-2 pr-3">
                      {l.name}
                      <LotList lots={l.lots} />
                    </td>
                    <td className="px-3 py-2">{l.hsnCode ?? '—'}</td>
                    <td className="num px-3 py-2 text-right">{`${formatQuantity(l.quantity)} ${l.unit}`}</td>
                    {priced ? <td className="num py-2 pl-3 text-right">{l.value === null ? '—' : formatMoney(l.value)}</td> : null}
                  </tr>
                ))}
              </tbody>
              {c.total !== null ? (
                <tfoot>
                  <tr>
                    <td className="py-2 font-semibold" colSpan={3}>
                      {t('common:record.total')}
                    </td>
                    <td className="num py-2 pl-3 text-right font-semibold">{formatMoney(c.total)}</td>
                  </tr>
                </tfoot>
              ) : null}
            </table>
          </div>
          {c.note ? <p className="text-sm text-text">{c.note}</p> : null}
          <p className="text-sm text-text-muted">{t('jobWork:challan.notSale')}</p>
          <div className="flex justify-between gap-8 pt-10 text-sm text-text-muted">
            <span>{t('jobWork:challan.receivedBy')}</span>
            <span>{t('jobWork:challan.signature', { name: c.from.name })}</span>
          </div>
        </div>
      </PrintSheet>
    </div>
  );
}
