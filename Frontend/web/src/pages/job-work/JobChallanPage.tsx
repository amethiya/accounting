import type { JobChallan } from '@books/shared';
import { useParams } from 'react-router-dom';

import { getJobChallan } from '../../shared/api/job-work.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { stateName, useJobWorkTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney, formatQuantity } from '../../shared/lib/money.js';
import { ApiErrorState, BackLink, LotList, PageSkeleton, PrintSheet, Table, TableBody, TableCell, TableColumn, TableFooter, TableHeader, TableRow } from '../../shared/ui/index.js';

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
  if (!c) return <PageSkeleton variant="detail" />;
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
          <Table bare maxHeight="none">
            <TableHeader>
              <TableRow>
                <TableColumn>{t('common:record.item')}</TableColumn>
                <TableColumn>{t('jobWork:challan.hsn')}</TableColumn>
                <TableColumn kind="number">{t('common:record.quantity')}</TableColumn>
                {priced ? <TableColumn kind="money">{t('jobWork:challan.value')}</TableColumn> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {c.lines.map((l, i) => (
                <TableRow key={i}>
                  <TableCell>
                    {l.name}
                    <LotList lots={l.lots} />
                  </TableCell>
                  <TableCell>{l.hsnCode ?? '—'}</TableCell>
                  <TableCell kind="number">{`${formatQuantity(l.quantity)} ${l.unit}`}</TableCell>
                  {priced ? <TableCell kind="money">{l.value === null ? '—' : formatMoney(l.value)}</TableCell> : null}
                </TableRow>
              ))}
            </TableBody>
            {c.total !== null ? (
              <TableFooter>
                <tr>
                  <TableCell colSpan={3}>{t('common:record.total')}</TableCell>
                  <TableCell kind="money">{formatMoney(c.total)}</TableCell>
                </tr>
              </TableFooter>
            ) : null}
          </Table>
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
