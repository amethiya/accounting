import { Link } from 'react-router-dom';

import { translateApiError, useYearEndTranslation } from '../../../shared/i18n/index.js';
import { absMoney, formatDrCr } from '../../../shared/lib/money.js';
import { Alert, Button, Skeleton, Table, TableBody, TableCell, TableColumn, TableHeader, TableRow } from '../../../shared/ui/index.js';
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
        <Table maxHeight="none" className="min-w-[32rem]">
          <caption className="sr-only">{t('yearEnd:carry.caption')}</caption>
          <TableHeader>
            <tr>
              <TableColumn>{t('yearEnd:col.ledger')}</TableColumn>
              <TableColumn align="right">{t('yearEnd:carry.closing')}</TableColumn>
              <TableColumn align="right">{t('yearEnd:carry.opening')}</TableColumn>
              <TableColumn align="right">{t('yearEnd:carry.delta')}</TableColumn>
            </tr>
          </TableHeader>
          <TableBody>
            {data.differences.map((d) => (
              <TableRow key={d.ledgerId}>
                <TableCell rowHeader>
                  <Link to={`/accounting/ledgers/${d.ledgerId}`} className="text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    {d.name}
                  </Link>
                </TableCell>
                <TableCell kind="money">{balance(d.closing)}</TableCell>
                <TableCell kind="money">{balance(d.nextOpening)}</TableCell>
                <TableCell kind="money">{balance(d.delta)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : null}
    </div>
  );
}
