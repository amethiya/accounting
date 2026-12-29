import { loanRateBody, loanRepaymentBody, loanUpdateBody } from '@books/shared';
import type { LoanDetail, LoanInstalment, LoanRepaymentView, RepaymentKind } from '@books/shared';
import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import { CashBankSelect } from '../../entities/bank-account/index.js';
import { PartySelect } from '../../entities/party/index.js';
import type { PartyOption } from '../../entities/party/index.js';
import { changeLoanRate, getLoan, repayLoan, undoLoanRepayment, updateLoan } from '../../shared/api/loans.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useLoansTranslation } from '../../shared/i18n/index.js';
import { formatDate, todayIso } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { Alert, ApiErrorState, Button, Can, DescriptionList, Drawer, Form, PageSkeleton, PlainTable, ReasonDialog, SectionCard, StatusChip, VoucherLink, col, toast } from '../../shared/ui/index.js';

/** Records an instalment or an early payment. The split starts from the schedule and can follow the bank's own figures. */
function RepaymentForm({ loan, kind, onDone }: { loan: LoanDetail; kind: RepaymentKind; onDone: () => void }) {
  const { t } = useLoansTranslation();
  const save = useModuleMutation((body: Parameters<typeof repayLoan>[1]) => repayLoan(loan.id, body));
  const next = loan.upcoming[0];
  const emi = kind === 'emi';
  return (
    <Form
      schema={loanRepaymentBody}
      initialValues={{
        kind: kind as string,
        date: todayIso(),
        principal: emi ? (next?.principal ?? '') : '',
        interest: emi ? (next?.interest ?? '') : '',
        charges: '',
        paidFromLedgerId: '',
        afterPrepayment: 'shorter',
        version: loan.version,
      }}
      submitLabel={t(emi ? 'loans:repay.emi' : 'loans:repay.prepayment')}
      onCancel={onDone}
      onSubmit={async (body) => {
        await save.mutateAsync(body);
        toast({ tone: 'success', title: t('loans:repay.done') });
        onDone();
      }}
      fields={[
        { name: 'date', label: t('loans:repay.date'), type: 'date', required: true },
        {
          name: 'paidFromLedgerId',
          label: t('loans:repay.from'),
          type: 'custom',
          required: true,
          show: () => loan.kind === 'business',
          render: ({ value, onChange }) => <CashBankSelect value={value as string} onChange={onChange} />,
        },
        { name: 'principal', label: t('loans:repay.principal'), type: 'money', required: true, hint: emi ? t('loans:repay.splitHint') : undefined },
        { name: 'interest', label: t('loans:repay.interest'), type: 'money' },
        { name: 'charges', label: t('loans:repay.charges'), type: 'money' },
        {
          name: 'afterPrepayment',
          label: t('loans:repay.after'),
          type: 'select',
          show: () => !emi,
          options: (['shorter', 'smaller'] as const).map((v) => ({ value: v, label: t(`loans:repay.${v}`) })),
        },
      ]}
    />
  );
}

type Panel = RepaymentKind | 'edit' | 'rate' | null;

/** `/loans/list/:id`: one loan, its payments and the instalments still to come. */
export function LoanPage() {
  const { t } = useLoansTranslation();
  const { id = '' } = useParams();
  const query = useModuleQuery(['loans', 'one', id], (signal) => getLoan(id, signal));
  const [panel, setPanel] = useState<Panel>(null);
  const [undoing, setUndoing] = useState<LoanRepaymentView | null>(null);
  const update = useModuleMutation((body: Parameters<typeof updateLoan>[1]) => updateLoan(id, body));
  const rate = useModuleMutation((body: Parameters<typeof changeLoanRate>[1]) => changeLoanRate(id, body));
  const undo = useModuleMutation(({ repaymentId, ...body }: { repaymentId: string; reason: string; version: number }) => undoLoanRepayment(id, repaymentId, body));
  const close = () => setPanel(null);

  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('loans:what')} />;
  const loan = query.data;
  if (!loan) return <PageSkeleton variant="detail" />;
  const saved = () => {
    toast({ tone: 'success', title: t('common:record.saved') });
    close();
  };

  return (
    <div className="flex flex-col gap-4">
      <Link to="/loans/list" className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        {t('loans:detail.back')}
      </Link>
      {loan.kind === 'personal' ? <Alert tone="info" title={t('loans:detail.personalNote')} /> : null}
      <SectionCard
        title={loan.name}
        description={loan.code}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip tone={loan.status === 'active' ? 'info' : 'success'}>{t(`loans:status.${loan.status}`)}</StatusChip>
            <Can permission="loans.edit">
              <Button variant="secondary" onClick={() => setPanel('edit')}>
                {t('loans:detail.edit')}
              </Button>
              {loan.status === 'active' ? (
                <Button variant="secondary" onClick={() => setPanel('rate')}>
                  {t('loans:rate.action')}
                </Button>
              ) : null}
            </Can>
            {loan.status === 'active' ? (
              <Can permission="loans.approve">
                <Button variant="secondary" onClick={() => setPanel('prepayment')}>
                  {t('loans:repay.prepayment')}
                </Button>
                <Button onClick={() => setPanel('emi')}>{t('loans:repay.emi')}</Button>
              </Can>
            ) : null}
          </div>
        }
      >
        <DescriptionList
          items={[
            { label: t('loans:field.outstanding'), value: formatMoney(loan.outstanding) },
            { label: t('loans:field.emi'), value: formatMoney(loan.emi) },
            { label: t('loans:field.annualRate'), value: `${loan.annualRate}%` },
            { label: t('loans:field.paid'), value: String(loan.paidCount) },
            { label: t('loans:detail.interestPaid'), value: formatMoney(loan.interestPaid) },
            { label: t('loans:detail.interestToCome'), value: formatMoney(loan.interestToCome) },
            { label: t('loans:field.principal'), value: formatMoney(loan.principal) },
            { label: t('loans:field.startDate'), value: formatDate(loan.startDate) },
            ...(loan.lender ? [{ label: t('loans:field.lender'), value: loan.lender.name }] : []),
            ...(loan.accountNumber ? [{ label: t('loans:field.accountNumber'), value: loan.accountNumber }] : []),
            ...(loan.ledger ? [{ label: t('loans:field.ledger'), value: loan.ledger.name }] : []),
            ...(loan.receiptVoucherId ? [{ label: t('loans:detail.receipt'), value: <VoucherLink id={loan.receiptVoucherId} /> }] : []),
            ...(loan.notes ? [{ label: t('loans:field.notes'), value: loan.notes }] : []),
          ]}
        />
      </SectionCard>
      <SectionCard title={t('loans:detail.repayments')}>
        <PlainTable<LoanRepaymentView>
          tableId="loans.repayments"
          rows={loan.repayments}
          emptyTitle={t('loans:detail.noRepayments')}
          columns={[
            col('date', t('loans:col.date'), (r) => formatDate(r.date), { kind: 'date', mobile: 'title' }),
            col('kind', t('loans:field.kind'), (r) => t(`loans:repaymentKind.${r.kind}`), { mobile: 'subtitle' }),
            col('principal', t('loans:col.principal'), (r) => formatMoney(r.principal), { kind: 'money' }),
            col('interest', t('loans:col.interest'), (r) => formatMoney(r.interest), { kind: 'money' }),
            col('charges', t('loans:col.charges'), (r) => formatMoney(r.charges), { kind: 'money' }),
            col('total', t('loans:col.amount'), (r) => formatMoney(r.total), { kind: 'money' }),
            col('after', t('loans:col.balance'), (r) => formatMoney(r.outstandingAfter), { kind: 'money' }),
            col('voucher', t('common:record.viewVoucher'), (r) => <VoucherLink id={r.voucherId} />),
            col('undo', t('common:record.actions'), (r) =>
              r.canUndo ? (
                <Can permission="loans.delete">
                  <Button size="sm" variant="secondary" onClick={() => setUndoing(r)}>
                    {t('loans:repay.undo')}
                  </Button>
                </Can>
              ) : null,
            ),
          ]}
        />
      </SectionCard>
      <SectionCard title={t('loans:detail.upcoming')}>
        <PlainTable<LoanInstalment>
          tableId="loans.upcoming"
          rows={loan.upcoming}
          getRowId={(r) => String(r.number)}
          emptyTitle={t('loans:detail.noUpcoming')}
          columns={[
            col('number', t('loans:col.number'), (r) => String(r.number), { kind: 'number', mobile: 'subtitle' }),
            col('due', t('loans:col.dueDate'), (r) => formatDate(r.dueDate), { kind: 'date', mobile: 'title' }),
            col('principal', t('loans:col.principal'), (r) => formatMoney(r.principal), { kind: 'money' }),
            col('interest', t('loans:col.interest'), (r) => formatMoney(r.interest), { kind: 'money' }),
            col('amount', t('loans:col.amount'), (r) => formatMoney(r.amount), { kind: 'money' }),
            col('closing', t('loans:col.balance'), (r) => formatMoney(r.closing), { kind: 'money' }),
          ]}
        />
      </SectionCard>
      {loan.rateChanges.length > 0 ? (
        <SectionCard title={t('loans:detail.rates')}>
          <PlainTable<LoanDetail['rateChanges'][number]>
            tableId="loans.rates"
            rows={loan.rateChanges}
            emptyTitle=""
            columns={[
              col('on', t('loans:col.effectiveOn'), (r) => formatDate(r.effectiveOn), { kind: 'date', mobile: 'title' }),
              col('old', t('loans:col.oldRate'), (r) => `${r.oldRate}%`, { kind: 'number' }),
              col('new', t('loans:col.newRate'), (r) => `${r.newRate}%`, { kind: 'number' }),
              col('emi', t('loans:col.newEmi'), (r) => formatMoney(r.newEmi), { kind: 'money' }),
            ]}
          />
        </SectionCard>
      ) : null}

      <Drawer open={panel === 'emi' || panel === 'prepayment'} onOpenChange={(o) => (o ? undefined : close())} title={t(panel === 'prepayment' ? 'loans:repay.earlyTitle' : 'loans:repay.title')}>
        {panel === 'emi' || panel === 'prepayment' ? <RepaymentForm loan={loan} kind={panel} onDone={close} /> : null}
      </Drawer>
      <Drawer open={panel === 'edit'} onOpenChange={(o) => (o ? undefined : close())} title={t('loans:detail.edit')}>
        <Form
          columns={1}
          schema={loanUpdateBody}
          initialValues={{ name: loan.name, lenderId: loan.lender as PartyOption | null, accountNumber: loan.accountNumber ?? '', notes: loan.notes ?? '', version: loan.version }}
          onCancel={close}
          onSubmit={async (body) => {
            await update.mutateAsync(body);
            saved();
          }}
          fields={[
            { name: 'name', label: t('loans:field.name'), type: 'text', required: true, validation: { maxLength: 120 } },
            { name: 'lenderId', label: t('loans:field.lender'), type: 'custom', render: ({ value, onChange }) => <PartySelect value={value as PartyOption | null} onChange={onChange} /> },
            { name: 'accountNumber', label: t('loans:field.accountNumber'), type: 'text', validation: { maxLength: 60 } },
            { name: 'notes', label: t('loans:field.notes'), type: 'textarea' },
          ]}
        />
      </Drawer>
      <Drawer open={panel === 'rate'} onOpenChange={(o) => (o ? undefined : close())} title={t('loans:rate.title')}>
        <Form
          columns={1}
          schema={loanRateBody}
          initialValues={{ effectiveOn: todayIso(), annualRate: '', emi: '', version: loan.version }}
          onCancel={close}
          onSubmit={async (body) => {
            await rate.mutateAsync(body);
            toast({ tone: 'success', title: t('loans:rate.done') });
            close();
          }}
          fields={[
            { name: 'effectiveOn', label: t('loans:rate.effectiveOn'), type: 'date', required: true },
            { name: 'annualRate', label: t('loans:field.annualRate'), type: 'percent', required: true },
            { name: 'emi', label: t('loans:col.newEmi'), type: 'money', hint: t('loans:hint.emi') },
          ]}
        />
      </Drawer>
      <ReasonDialog
        open={undoing !== null}
        onOpenChange={(o) => (o ? undefined : setUndoing(null))}
        title={t('loans:repay.undoTitle')}
        description={t('loans:repay.undoBody')}
        reasonLabel={t('common:record.reason')}
        confirmLabel={t('loans:repay.undo')}
        cancelLabel={t('common:actions.cancel')}
        onSubmit={async (reason) => {
          if (!undoing) return;
          await undo.mutateAsync({ repaymentId: undoing.id, reason, version: loan.version });
          toast({ tone: 'success', title: t('loans:repay.undone') });
          setUndoing(null);
        }}
      />
    </div>
  );
}
