import { payrollPaymentBody, payslipUpdateBody } from '@books/shared';
import type { PayrollRunDetail, PayslipView } from '@books/shared';
import { Banknote, Receipt, Users, Wallet } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';

import { CashBankSelect } from '../../entities/bank-account/index.js';
import { approvePayRun, cancelPayRun, getPayRun, recordPayrollPayment, refreshPayRun, reopenPayRun, undoPayrollPayment, updatePayslip } from '../../shared/api/payroll.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { translateApiError, usePayrollTranslation } from '../../shared/i18n/index.js';
import { formatDate, formatMonth, todayIso } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { ApiErrorState, BackLink, Button, Can, ConfirmAction, Drawer, Form, PageSkeleton, PlainTable, ReasonAction, SectionCard, StatCard, StatusChip, VoucherLink, col, toast } from '../../shared/ui/index.js';

type Due = PayrollRunDetail['dues'][number];

/** `/payroll/runs/:id`: one month. Correct the payslips, approve, then record what was paid. */
export function PayRunPage() {
  const { t, i18n } = usePayrollTranslation();
  const navigate = useNavigate();
  const { id = '' } = useParams();
  const query = useModuleQuery(['payroll', 'run', id], (signal) => getPayRun(id, signal));
  const [slip, setSlip] = useState<PayslipView | null>(null);
  const [due, setDue] = useState<Due | null>(null);
  const saveSlip = useModuleMutation(({ slipId, ...body }: Parameters<typeof updatePayslip>[1] & { slipId: string }) => updatePayslip(slipId, body));
  const refresh = useModuleMutation((version: number) => refreshPayRun(id, version));
  const cancel = useModuleMutation((version: number) => cancelPayRun(id, version));
  const approve = useModuleMutation((version: number) => approvePayRun(id, version));
  const reopen = useModuleMutation((body: { reason: string; version: number }) => reopenPayRun(id, body));
  const pay = useModuleMutation((body: Parameters<typeof recordPayrollPayment>[1]) => recordPayrollPayment(id, body));
  const undo = useModuleMutation(({ paymentId, ...body }: { paymentId: string; reason: string; version: number }) => undoPayrollPayment(paymentId, body));

  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('payroll:tab.runs')} />;
  const run = query.data;
  if (!run) return <PageSkeleton variant="figures" />;
  const draft = run.status === 'draft';

  return (
    <div className="flex flex-col gap-4">
      <BackLink to="/payroll/runs">{t('payroll:run.back')}</BackLink>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-3 text-lg font-semibold text-text">
          {t('payroll:run.title', { month: formatMonth(run.month, i18n.language) })}
          <StatusChip tone={draft ? 'neutral' : 'success'}>{t(`payroll:status.${run.status}`)}</StatusChip>
        </h2>
        <div className="flex flex-wrap gap-2">
          {draft ? (
            <>
              <Can permission="payroll.edit">
                <ConfirmAction
                  variant="ghost"
                  danger
                  label={t('payroll:run.cancel')}
                  body={t('payroll:run.cancelBody')}
                  onConfirm={async () => {
                    await cancel.mutateAsync(run.version);
                    navigate('/payroll/runs');
                  }}
                />
                <Button variant="secondary" onClick={() => void refresh.mutateAsync(run.version).then(() => toast({ tone: 'success', title: t('common:record.saved') }), (e: unknown) => toast({ tone: 'danger', title: translateApiError(e) }))}>
                  {t('payroll:run.refresh')}
                </Button>
              </Can>
              <Can permission="payroll.approve">
                <ConfirmAction label={t('payroll:run.approve')} body={t('payroll:run.approveBody')} done={t('payroll:run.approved')} onConfirm={() => approve.mutateAsync(run.version)} />
              </Can>
            </>
          ) : (
            <Can permission="payroll.approve">
              <ReasonAction label={t('payroll:run.reopen')} onSubmit={(reason) => reopen.mutateAsync({ reason, version: run.version })} />
            </Can>
          )}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard tone="primary" icon={Users} label={t('payroll:runs.people')} value={String(run.people)} />
        <StatCard tone="info" icon={Banknote} label={t('payroll:runs.gross')} value={formatMoney(run.gross)} />
        <StatCard tone="success" icon={Wallet} label={t('payroll:runs.net')} value={formatMoney(run.net)} />
        <StatCard tone="warning" icon={Receipt} label={t('payroll:runs.cost')} value={formatMoney(run.cost)} />
      </div>
      <SectionCard title={t('payroll:run.slips')}>
        <PlainTable<PayslipView>
          tableId="payroll.slips"
          rows={run.slips}
          emptyTitle=""
          columns={[
            col('name', t('payroll:field.name'), (r) => <span className="font-medium">{r.employee.name}</span>, { mobile: 'title' }),
            col('unpaid', t('payroll:slip.unpaidDays'), (r) => r.unpaidDays, { kind: 'number' }),
            col('gross', t('payroll:slip.gross'), (r) => formatMoney(r.gross), { kind: 'money' }),
            col('deductions', t('payroll:slip.deductions'), (r) => formatMoney(r.deductions), { kind: 'money' }),
            col('net', t('payroll:runs.net'), (r) => formatMoney(r.net), { kind: 'money' }),
            col('actions', t('common:record.actions'), (r) => (
              <span className="flex flex-wrap items-center gap-3">
                <Link className="text-primary hover:underline" to={`/payroll/slips/${r.id}`}>
                  {t('payroll:run.open')}
                </Link>
                {draft ? (
                  <Can permission="payroll.edit">
                    <Button size="sm" variant="secondary" onClick={() => setSlip(r)}>
                      {t('payroll:run.correct')}
                    </Button>
                  </Can>
                ) : null}
              </span>
            )),
          ]}
        />
      </SectionCard>
      <SectionCard title={t('payroll:run.dues')} {...(run.voucherId ? { actions: <VoucherLink id={run.voucherId} /> } : {})}>
        <PlainTable<Due>
          tableId="payroll.dues"
          rows={run.dues}
          getRowId={(r) => r.what}
          emptyTitle=""
          columns={[
            col('what', t('payroll:pay.what'), (r) => t(`payroll:due.${r.what}`), { mobile: 'title' }),
            col('amount', t('payroll:pay.amount'), (r) => formatMoney(r.amount), { kind: 'money' }),
            col('state', t('payroll:field.status'), (r) =>
              r.payment ? (
                <span className="flex flex-wrap items-center gap-3">
                  <StatusChip tone="success">{t('payroll:pay.paidOn', { date: formatDate(r.payment.date) })}</StatusChip>
                  {r.payment.voucherId ? <VoucherLink id={r.payment.voucherId} /> : null}
                  <Can permission="payroll.approve">
                    <ReasonAction size="sm" label={t('payroll:pay.undo')} onSubmit={(reason) => undo.mutateAsync({ paymentId: r.payment!.id, reason, version: run.version })} />
                  </Can>
                </span>
              ) : (
                <span className="flex flex-wrap items-center gap-3">
                  <StatusChip tone={draft ? 'neutral' : 'warning'}>{t('payroll:pay.due')}</StatusChip>
                  {draft ? null : (
                    <Can permission="payroll.approve">
                      <Button size="sm" onClick={() => setDue(r)}>
                        {t('payroll:pay.action')}
                      </Button>
                    </Can>
                  )}
                </span>
              ),
            ),
          ]}
        />
      </SectionCard>

      <Drawer open={slip !== null} onOpenChange={(o) => (o ? undefined : setSlip(null))} title={slip?.employee.name ?? ''}>
        {slip ? (
          <Form
            columns={1}
            schema={payslipUpdateBody}
            initialValues={{
              unpaidDays: slip.unpaidDays,
              extraPay: slip.extraPay,
              extraNote: slip.extraNote ?? '',
              professionalTax: slip.professionalTax,
              incomeTax: slip.incomeTax,
              otherDeduction: slip.otherDeduction,
              deductionNote: slip.deductionNote ?? '',
              version: slip.version,
            }}
            onCancel={() => setSlip(null)}
            onSubmit={async (body) => {
              await saveSlip.mutateAsync({ ...body, slipId: slip.id });
              toast({ tone: 'success', title: t('common:record.saved') });
              setSlip(null);
            }}
            fields={[
              { name: 'unpaidDays', label: t('payroll:slip.unpaidDays'), type: 'text', validation: { maxLength: 4 } },
              { name: 'extraPay', label: t('payroll:slip.extraPay'), type: 'money', hint: t('payroll:slip.extraHint') },
              { name: 'extraNote', label: t('payroll:slip.extraNote'), type: 'text', validation: { maxLength: 120 }, show: (v) => Number(v.extraPay) > 0 },
              { name: 'professionalTax', label: t('payroll:slip.professionalTax'), type: 'money' },
              { name: 'incomeTax', label: t('payroll:slip.incomeTax'), type: 'money' },
              { name: 'otherDeduction', label: t('payroll:slip.otherDeduction'), type: 'money', hint: t('payroll:slip.deductionHint') },
              { name: 'deductionNote', label: t('payroll:slip.deductionNote'), type: 'text', validation: { maxLength: 120 }, show: (v) => Number(v.otherDeduction) > 0 },
            ]}
          />
        ) : null}
      </Drawer>
      <Drawer open={due !== null} onOpenChange={(o) => (o ? undefined : setDue(null))} title={t('payroll:pay.title')} {...(due ? { description: `${t(`payroll:due.${due.what}`)}: ${formatMoney(due.amount)}` } : {})}>
        {due ? (
          <Form
            columns={1}
            schema={payrollPaymentBody}
            initialValues={{ what: due.what as string, date: todayIso(), paidFromLedgerId: '', reference: '', version: run.version }}
            submitLabel={t('payroll:pay.action')}
            onCancel={() => setDue(null)}
            onSubmit={async (body) => {
              await pay.mutateAsync(body);
              toast({ tone: 'success', title: t('payroll:pay.done') });
              setDue(null);
            }}
            fields={[
              { name: 'date', label: t('payroll:pay.date'), type: 'date', required: true },
              { name: 'paidFromLedgerId', label: t('payroll:pay.from'), type: 'custom', required: true, render: ({ value, onChange }) => <CashBankSelect value={value as string} onChange={onChange} /> },
              { name: 'reference', label: t('payroll:pay.reference'), type: 'text', validation: { maxLength: 60 } },
            ]}
          />
        ) : null}
      </Drawer>
    </div>
  );
}
