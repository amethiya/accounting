import { employeeBody } from '@books/shared';
import type { EmployeeBody, EmployeeDetail } from '@books/shared';

import { usePayrollTranslation } from '../../shared/i18n/index.js';
import { todayIso } from '../../shared/lib/dates.js';
import { RecordForm } from '../../shared/ui/index.js';

/** Add or edit a person on the payroll. Their pay is set separately, because it changes over time. */
export function EmployeeForm({ employee: e, onSubmit, onCancel }: { employee?: EmployeeDetail | undefined; onSubmit: (body: EmployeeBody) => Promise<unknown>; onCancel: () => void }) {
  const { t } = usePayrollTranslation();
  return (
    <RecordForm
      schema={employeeBody}
      initial={{
        name: e?.name ?? '',
        code: e?.code ?? '',
        designation: e?.designation ?? '',
        department: e?.department ?? '',
        joinedOn: e?.joinedOn ?? todayIso(),
        leftOn: e?.leftOn ?? '',
        phone: e?.phone ?? '',
        email: e?.email ?? '',
        pan: e?.pan ?? '',
        bankAccount: e?.bankAccount ?? '',
        ifsc: e?.ifsc ?? '',
        pfOn: e?.pfOn ?? false,
        pfFullPay: e?.pfFullPay ?? false,
        pensionOn: e?.pensionOn ?? true,
        uan: e?.uan ?? '',
        esiOn: e?.esiOn ?? false,
        esiNumber: e?.esiNumber ?? '',
        professionalTax: e?.professionalTax ?? '',
        incomeTax: e?.incomeTax ?? '',
      }}
      onSubmit={onSubmit}
      onCancel={onCancel}
      fields={[
        { name: 'name', label: t('payroll:field.name'), kind: 'text', required: true, maxLength: 160 },
        { name: 'code', label: t('payroll:field.code'), kind: 'text', maxLength: 20, hint: t('payroll:field.codeHint') },
        { name: 'designation', label: t('payroll:field.designation'), kind: 'text', maxLength: 80 },
        { name: 'department', label: t('payroll:field.department'), kind: 'text', maxLength: 80 },
        { name: 'joinedOn', label: t('payroll:field.joinedOn'), kind: 'date', required: true },
        { name: 'leftOn', label: t('payroll:field.leftOn'), kind: 'date' },
        { name: 'phone', label: t('payroll:field.phone'), kind: 'text', maxLength: 30 },
        { name: 'email', label: t('payroll:field.email'), kind: 'text' },
        { name: 'pan', label: t('payroll:field.pan'), kind: 'text', maxLength: 10 },
        { name: 'bankAccount', label: t('payroll:field.bankAccount'), kind: 'text', maxLength: 34 },
        { name: 'ifsc', label: t('payroll:field.ifsc'), kind: 'text', maxLength: 11 },
        { name: 'pfOn', label: t('payroll:field.pfOn'), kind: 'checkbox', wide: true },
        { name: 'uan', label: t('payroll:field.uan'), kind: 'text', maxLength: 12, show: (v) => v.pfOn },
        { name: 'pfFullPay', label: t('payroll:field.pfFullPay'), kind: 'checkbox', show: (v) => v.pfOn },
        { name: 'pensionOn', label: t('payroll:field.pensionOn'), kind: 'checkbox', show: (v) => v.pfOn },
        { name: 'esiOn', label: t('payroll:field.esiOn'), kind: 'checkbox', wide: true },
        { name: 'esiNumber', label: t('payroll:field.esiNumber'), kind: 'text', maxLength: 10, show: (v) => v.esiOn },
        { name: 'professionalTax', label: t('payroll:field.professionalTax'), kind: 'money' },
        { name: 'incomeTax', label: t('payroll:field.incomeTax'), kind: 'money' },
      ]}
    />
  );
}
