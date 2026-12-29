import { employeePayBody } from '@books/shared';
import type { EmployeeDetail, EmployeePayView } from '@books/shared';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import { EmployeeForm } from './EmployeeForm.js';
import { getEmployee, setEmployeePay, updateEmployee } from '../../shared/api/payroll.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { usePayrollTranslation } from '../../shared/i18n/index.js';
import { formatDate, formatMonth, todayIso } from '../../shared/lib/dates.js';
import { formatMoney, sumMoney } from '../../shared/lib/money.js';
import { Alert, ApiErrorState, BackLink, Button, Can, DescriptionList, Drawer, Form, PageSkeleton, PlainTable, SectionCard, StatusChip, col, toast } from '../../shared/ui/index.js';

/** `/payroll/employees/:id`: one person, their pay over time and their payslips. */
export function EmployeePage() {
  const { t, i18n } = usePayrollTranslation();
  const navigate = useNavigate();
  const { id = '' } = useParams();
  const query = useModuleQuery(['payroll', 'employee', id], (signal) => getEmployee(id, signal));
  const [panel, setPanel] = useState<'edit' | 'pay' | null>(null);
  const update = useModuleMutation((body: Parameters<typeof updateEmployee>[1]) => updateEmployee(id, body));
  const pay = useModuleMutation((body: Parameters<typeof setEmployeePay>[1]) => setEmployeePay(id, body));
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('payroll:tab.employees')} />;
  const e = query.data;
  if (!e) return <PageSkeleton variant="detail" />;
  const saved = () => {
    toast({ tone: 'success', title: t('common:record.saved') });
    setPanel(null);
  };
  const latest = e.pay[0];
  return (
    <div className="flex flex-col gap-4">
      <BackLink to="/payroll/employees">{t('payroll:employee.back')}</BackLink>
      <SectionCard
        title={e.name}
        description={e.code}
        actions={
          <Can permission="payroll.edit">
            <Button variant="secondary" onClick={() => setPanel('edit')}>
              {t('payroll:employee.edit')}
            </Button>
            <Button onClick={() => setPanel('pay')}>{t('payroll:employee.setPay')}</Button>
          </Can>
        }
      >
        <DescriptionList
          items={[
            { label: t('payroll:field.monthlyPay'), value: e.monthlyPay ? formatMoney(e.monthlyPay) : t('payroll:employees.noPay') },
            { label: t('payroll:field.joinedOn'), value: formatDate(e.joinedOn) },
            ...(e.leftOn ? [{ label: t('payroll:field.leftOn'), value: formatDate(e.leftOn) }] : []),
            ...(['designation', 'department', 'phone', 'email', 'pan', 'bankAccount', 'ifsc', 'uan', 'esiNumber'] as const).flatMap((k) => (e[k] ? [{ label: t(`payroll:field.${k}`), value: e[k] }] : [])),
            ...(['pfOn', 'esiOn'] as const).map((k) => ({ label: t(`payroll:field.${k}`), value: t(e[k] ? 'common:yes' : 'common:no') })),
          ]}
        />
      </SectionCard>
      <SectionCard title={t('payroll:employee.payHistory')}>
        {latest ? (
          <PlainTable<EmployeePayView>
            tableId="payroll.pay"
            rows={e.pay}
            emptyTitle=""
            columns={[
              col('from', t('payroll:field.effectiveFrom'), (r) => formatDate(r.effectiveFrom), { kind: 'date', mobile: 'title' }),
              ...(['basic', 'hra', 'conveyance', 'special', 'total'] as const).map((k) => col<EmployeePayView>(k, t(`payroll:field.${k}`), (r) => formatMoney(r[k]), { kind: 'money' })),
            ]}
          />
        ) : (
          <Alert tone="info" title={t('payroll:employee.noPay')} />
        )}
      </SectionCard>
      <SectionCard title={t('payroll:employee.slips')}>
        <PlainTable<EmployeeDetail['slips'][number]>
          tableId="payroll.employeeSlips"
          rows={e.slips}
          emptyTitle={t('payroll:employee.noSlips')}
          onRowClick={(r) => navigate(`/payroll/slips/${r.id}`)}
          columns={[
            col('month', t('payroll:field.month'), (r) => formatMonth(r.month, i18n.language), { mobile: 'title' }),
            col('gross', t('payroll:slip.gross'), (r) => formatMoney(r.gross), { kind: 'money' }),
            col('net', t('payroll:slip.net'), (r) => formatMoney(r.net), { kind: 'money' }),
            col('status', t('payroll:field.status'), (r) => <StatusChip tone={r.approved ? 'success' : 'neutral'}>{t(r.approved ? 'payroll:status.approved' : 'payroll:status.draft')}</StatusChip>, { kind: 'status' }),
          ]}
        />
      </SectionCard>
      <Drawer open={panel === 'edit'} onOpenChange={(o) => (o ? undefined : setPanel(null))} size="lg" title={t('payroll:employee.edit')}>
        <EmployeeForm
          employee={e}
          onCancel={() => setPanel(null)}
          onSubmit={async (body) => {
            await update.mutateAsync({ ...body, version: e.version });
            saved();
          }}
        />
      </Drawer>
      <Drawer open={panel === 'pay'} onOpenChange={(o) => (o ? undefined : setPanel(null))} title={t('payroll:employee.setPay')} description={t('payroll:employee.payNote')}>
        <Form
          columns={1}
          schema={employeePayBody}
          initialValues={{ effectiveFrom: latest ? todayIso() : e.joinedOn, basic: latest?.basic ?? '', hra: latest?.hra ?? '', conveyance: latest?.conveyance ?? '', special: latest?.special ?? '' }}
          onCancel={() => setPanel(null)}
          onSubmit={async (body) => {
            await pay.mutateAsync(body);
            saved();
          }}
          fields={[
            { name: 'effectiveFrom', label: t('payroll:field.effectiveFrom'), type: 'date', required: true },
            { name: 'basic', label: t('payroll:field.basic'), type: 'money', required: true },
            { name: 'hra', label: t('payroll:field.hra'), type: 'money' },
            { name: 'conveyance', label: t('payroll:field.conveyance'), type: 'money' },
            { name: 'special', label: t('payroll:field.special'), type: 'money' },
          ]}
        >
          {({ values: v }) => (
            <p className="flex justify-between border-t border-border pt-3 text-sm font-semibold">
              <span>{t('payroll:field.total')}</span>
              <span className="num">{formatMoney(sumMoney([v.basic, v.hra, v.conveyance, v.special].map((x) => (/^\d+(\.\d{1,2})?$/.test(x) ? x : '0'))))}</span>
            </p>
          )}
        </Form>
      </Drawer>
    </div>
  );
}
