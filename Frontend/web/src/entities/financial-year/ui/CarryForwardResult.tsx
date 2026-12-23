import { Link } from 'react-router-dom';

import { translateApiError, useYearEndTranslation } from '../../../shared/i18n/index.js';
import { absMoney, formatDrCr } from '../../../shared/lib/money.js';
import { REPORT_NUM, REPORT_ROW, REPORT_TABLE, REPORT_TH, REPORT_THEAD } from '../../../shared/lib/reportTable.js';
import { Alert, Button, Skeleton } from '../../../shared/ui/index.js';
import { useCarryForward } from '../model/queries.js';

/** Signed, debit positive, as `₹1,250.00 Dr`. */
const balance = (amount: string): string => formatDrCr(absMoney(amount), amount.startsWith('-') ? 'cr' : 'dr');

/** The proof that the next year opened with this year's closing balances, ledger by ledger (T-2002 D9). */
export function CarryForwardResult({ financialYearId }: { financialYearId: string }) {
  const { t } = useYearEndTranslation();
  const query = useCarryForward(financialYearId);

  if (query.isError) {
    return (
      <Alert
        tone="warning"
        title={t('yearEnd:carry.failed')}
        description={
          <>
            {translateApiError(query.error)}{' '}
            <Button type="button" size="sm" variant="outline" onClick={() => void query.refetch()}>
              {t('common:actions.retry')}
            </Button>
          </>
        }
      />
    );
  }
  // Without the profit keys the request is never sent, so there is nothing to wait for.
  if (query.fetchStatus === 'idle' && !query.data) return null;
  if (!query.data) return <Skeleton className="h-16 w-full" />;

  const { data } = query;
  if (data.matches) {
    return (
      <Alert
        tone="success"
        title={t('yearEnd:carry.matches')}
        description={t('yearEnd:carry.matchesHint', { count: data.ledgersCompared, label: data.nextFinancialYear.label })}
      />
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <Alert tone="warning" title={t('yearEnd:carry.differs', { label: data.nextFinancialYear.label })} description={t('yearEnd:carry.differsHint')} />
      {data.differences.length > 0 ? (
        <div className="overflow-x-auto rounded-md border border-border">
          <table className={`${REPORT_TABLE} min-w-[32rem]`}>
            <caption className="sr-only">{t('yearEnd:carry.caption')}</caption>
            <thead className={REPORT_THEAD}>
              <tr>
                <th scope="col" className={`${REPORT_TH} text-left`}>{t('yearEnd:col.ledger')}</th>
                <th scope="col" className={`${REPORT_TH} text-right`}>{t('yearEnd:carry.closing')}</th>
                <th scope="col" className={`${REPORT_TH} text-right`}>{t('yearEnd:carry.opening')}</th>
                <th scope="col" className={`${REPORT_TH} text-right`}>{t('yearEnd:carry.delta')}</th>
              </tr>
            </thead>
            <tbody>
              {data.differences.map((d) => (
                <tr key={d.ledgerId} className={REPORT_ROW}>
                  <th scope="row" className="px-3 py-2 text-left font-normal">
                    <Link to={`/accounting/ledgers/${d.ledgerId}`} className="text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      {d.name}
                    </Link>
                  </th>
                  <td className={REPORT_NUM}>{balance(d.closing)}</td>
                  <td className={REPORT_NUM}>{balance(d.nextOpening)}</td>
                  <td className={REPORT_NUM}>{balance(d.delta)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
