import { Wallet } from 'lucide-react';

import { usePayrollTranslation } from '../../shared/i18n/index.js';
import { ModuleLayout } from '../../widgets/module-layout/index.js';

export function PayrollLayout() {
  const { t } = usePayrollTranslation();
  return (
    <ModuleLayout
      feature="payroll"
      icon={Wallet}
      title={t('payroll:page.title')}
      description={t('payroll:page.description')}
      tabs={[
        { to: '/payroll/runs', label: t('payroll:tab.runs') },
        { to: '/payroll/employees', label: t('payroll:tab.employees') },
        { to: '/payroll/report', label: t('payroll:tab.report') },
        { to: '/payroll/settings', label: t('payroll:tab.settings') },
      ]}
    />
  );
}
