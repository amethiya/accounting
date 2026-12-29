import type { ReasonBody } from '@books/shared';
import { useState } from 'react';
import { useParams } from 'react-router-dom';

import { BillFigures } from './YardMakeBillPage.js';
import { useCompanyProfile } from '../../entities/company/index.js';
import { getYardBill, voidYardBill } from '../../shared/api/market-yard.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useSession } from '../../shared/hooks/useSession.js';
import { useMarketYardTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney, formatQuantity, formatRate } from '../../shared/lib/money.js';
import { Alert, ApiErrorState, BackLink, Button, Can, PageSkeleton, PrintSheet, ReasonDialog, Table, TableBody, TableCell, TableColumn, TableHeader, TableRow, VoucherLink, toast } from '../../shared/ui/index.js';

/** `/market-yard/bills/:id`: one bill, to read, print or cancel. */
export function YardBillPage() {
  const { t } = useMarketYardTranslation();
  const { id = '' } = useParams();
  const query = useModuleQuery(['market-yard', 'bill', id], (signal) => getYardBill(id, signal));
  const company = useCompanyProfile(useSession().activeCompanyId).data?.name;
  const [cancelling, setCancelling] = useState(false);
  const cancel = useModuleMutation((body: ReasonBody) => voidYardBill(id, body));
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('marketYard:bills.what')} />;
  const bill = query.data;
  if (!bill) return <PageSkeleton variant="detail" />;
  const other = bill.side === 'buyer' ? 'seller' : 'buyer';
  return (
    <div className="flex flex-col gap-4">
      <BackLink to="/market-yard/bills">{t('marketYard:bills.back')}</BackLink>
      {bill.voided ? <Alert tone="warning" title={t('marketYard:bills.voidNote', { reason: bill.voidReason ?? '' })} /> : <p className="text-sm text-text-muted">{t('marketYard:bills.payNote')}</p>}
      <PrintSheet
        actions={
          bill.voided ? null : (
            <>
              <span className="self-center text-sm">
                <VoucherLink id={bill.voucherId} />
              </span>
              <Can permission="sales.delete">
                <Button variant="secondary" onClick={() => setCancelling(true)}>
                  {t('marketYard:bills.cancel')}
                </Button>
              </Can>
            </>
          )
        }
      >
        <div className="flex flex-col gap-6">
          <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
            <div>
              {company ? <p className="text-sm font-semibold text-text">{company}</p> : null}
              <h2 className="text-lg font-semibold text-text">{t(`marketYard:bills.${bill.side}Title`)}</h2>
              {bill.voided ? <p className="font-semibold text-danger">{t('marketYard:status.voided')}</p> : null}
            </div>
            <dl className="grid grid-cols-[auto_auto] gap-x-4 gap-y-1 text-sm text-text">
              <dt className="text-text-muted">{t('marketYard:bills.code')}</dt>
              <dd className="font-semibold">{bill.code}</dd>
              <dt className="text-text-muted">{t('marketYard:field.date')}</dt>
              <dd>{formatDate(bill.date)}</dd>
              <dt className="text-text-muted">{t('marketYard:bills.to')}</dt>
              <dd className="font-semibold">{bill.party.name}</dd>
            </dl>
          </header>
          <Table bare maxHeight="none">
            <TableHeader>
              <TableRow>
                <TableColumn>{t('marketYard:field.code')}</TableColumn>
                <TableColumn>{t('marketYard:field.item')}</TableColumn>
                <TableColumn>{t(`marketYard:field.${other}`)}</TableColumn>
                <TableColumn kind="number">{t('marketYard:field.bags')}</TableColumn>
                <TableColumn kind="number">{t('marketYard:field.weight')}</TableColumn>
                <TableColumn kind="money">{t('marketYard:field.rate')}</TableColumn>
                <TableColumn kind="money">{t('marketYard:field.amount')}</TableColumn>
              </TableRow>
            </TableHeader>
            <TableBody>
              {bill.sales.map((s) => (
                <TableRow key={s.id}>
                  <TableCell>{s.lot.code}</TableCell>
                  <TableCell>{s.item.name}</TableCell>
                  <TableCell>{s[other].name}</TableCell>
                  <TableCell kind="number">{s.bags}</TableCell>
                  <TableCell kind="number">{formatQuantity(s.weight)}</TableCell>
                  <TableCell kind="money">{t('marketYard:rateText', { rate: formatRate(s.rate), kg: s.ratePerKg })}</TableCell>
                  <TableCell kind="money">{formatMoney(s.amount)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <BillFigures side={bill.side} bill={bill} />
          {bill.note ? <p className="text-sm text-text">{bill.note}</p> : null}
          {company ? <p className="pt-10 text-right text-sm text-text-muted">{t('marketYard:bills.signature', { name: company })}</p> : null}
        </div>
      </PrintSheet>
      <ReasonDialog
        open={cancelling}
        onOpenChange={setCancelling}
        tone="danger"
        title={t('marketYard:bills.cancelTitle')}
        description={t('marketYard:bills.cancelBody')}
        reasonLabel={t('common:record.reason')}
        confirmLabel={t('marketYard:bills.cancel')}
        cancelLabel={t('marketYard:lot.keep')}
        onSubmit={async (reason) => {
          await cancel.mutateAsync({ reason, version: bill.version });
          toast({ tone: 'success', title: t('marketYard:bills.cancelled') });
        }}
      />
    </div>
  );
}
