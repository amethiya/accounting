import { useParams } from 'react-router-dom';

import { getPayslip } from '../../shared/api/payroll.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { usePayrollTranslation } from '../../shared/i18n/index.js';
import { formatMonth } from '../../shared/lib/dates.js';
import { formatMoney, isPositiveMoney, subMoney } from '../../shared/lib/money.js';
import { Alert, ApiErrorState, BackLink, CardSkeleton, DescriptionList, PrintSheet } from '../../shared/ui/index.js';

/** Title, then label and amount rows, leaving out what is zero. */
function Amounts({ title, rows, total }: { title: string; rows: [string, string][]; total?: [string, string] }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="border-b border-border pb-1 text-sm font-semibold text-text">{title}</h3>
      {rows
        .filter(([, amount]) => isPositiveMoney(amount))
        .map(([label, amount]) => (
          <p key={label} className="flex justify-between gap-4 text-sm text-text">
            <span>{label}</span>
            <span className="num">{formatMoney(amount)}</span>
          </p>
        ))}
      {total ? (
        <p className="flex justify-between gap-4 border-t border-border pt-2 text-sm font-semibold text-text">
          <span>{total[0]}</span>
          <span className="num">{formatMoney(total[1])}</span>
        </p>
      ) : null}
    </section>
  );
}

/** `/payroll/slips/:id`: a payslip to read or print for the employee. */
export function PayslipPage() {
  const { t, i18n } = usePayrollTranslation();
  const { id = '' } = useParams();
  const query = useModuleQuery(['payroll', 'slip', id], (signal) => getPayslip(id, signal));
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('payroll:slip.title')} />;
  const s = query.data;
  if (!s) return <CardSkeleton className="h-64" />;
  const note = (label: string, extra: string | null) => (extra ? `${label} (${extra})` : label);
  return (
    <div className="flex flex-col gap-4">
      <BackLink to="/payroll/runs">{t('payroll:run.back')}</BackLink>
      {s.status === 'draft' ? <Alert tone="info" title={t('payroll:slip.draft')} /> : null}
      <PrintSheet>
        <div className="flex flex-col gap-6">
          <header className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold text-text">{s.company}</h2>
            <span className="text-sm text-text-muted">
              {t('payroll:slip.title')}, {formatMonth(s.month, i18n.language)}
            </span>
          </header>
          <DescriptionList
            items={[
              { label: t('payroll:field.name'), value: s.employee.name },
              { label: t('payroll:field.code'), value: s.employee.code },
              ...(['designation', 'department', 'pan', 'uan', 'esiNumber', 'bankAccount'] as const).flatMap((k) => (s[k] ? [{ label: t(`payroll:field.${k}`), value: s[k] }] : [])),
              { label: t('payroll:slip.days'), value: t('payroll:slip.daysOf', { paid: String(Number(s.employedDays) - Number(s.unpaidDays)), total: s.employedDays }) },
            ]}
          />
          <div className="grid gap-6 md:grid-cols-2">
            <Amounts
              title={t('payroll:slip.earned')}
              rows={[
                [t('payroll:field.basic'), s.basic],
                [t('payroll:field.hra'), s.hra],
                [t('payroll:field.conveyance'), s.conveyance],
                [t('payroll:field.special'), s.special],
                [note(t('payroll:slip.extraPay'), s.extraNote), s.extraPay],
              ]}
              total={[t('payroll:slip.gross'), s.gross]}
            />
            <Amounts
              title={t('payroll:slip.deducted')}
              rows={[
                [t('payroll:slip.pf'), s.pfEmployee],
                [t('payroll:slip.esi'), s.esiEmployee],
                [t('payroll:slip.professionalTax'), s.professionalTax],
                [t('payroll:slip.incomeTax'), s.incomeTax],
                [note(t('payroll:slip.otherDeduction'), s.deductionNote), s.otherDeduction],
              ]}
              total={[t('payroll:slip.deductions'), subMoney(s.gross, s.net)]}
            />
          </div>
          <p className="flex justify-between gap-4 rounded-md bg-surface-muted p-3 font-semibold text-text">
            <span>{t('payroll:slip.net')}</span>
            <span className="num">{formatMoney(s.net)}</span>
          </p>
          <Amounts
            title={t('payroll:slip.employer')}
            rows={[
              [t('payroll:slip.pf'), s.pfEmployer],
              [t('payroll:slip.pension'), s.pension],
              [t('payroll:slip.insurance'), s.pfInsurance],
              [t('payroll:slip.esi'), s.esiEmployer],
            ]}
          />
        </div>
      </PrintSheet>
    </div>
  );
}
