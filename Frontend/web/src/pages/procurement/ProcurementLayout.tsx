import { PackageCheck } from 'lucide-react';

import { useProcurementTranslation } from '../../shared/i18n/index.js';
import { ModuleLayout } from '../../widgets/module-layout/index.js';

export function ProcurementLayout() {
  const { t } = useProcurementTranslation();
  return (
    <ModuleLayout
      feature="procurement"
      icon={PackageCheck}
      title={t('procurement:page.title')}
      description={t('procurement:page.description')}
      tabs={[
        { to: '/procurement/requests', label: t('procurement:tab.requests') },
        { to: '/procurement/receive', label: t('procurement:tab.receive') },
        { to: '/procurement/receipts', label: t('procurement:tab.receipts') },
        { to: '/procurement/bills', label: t('procurement:tab.bills'), permissions: ['purchase.view'] },
        { to: '/procurement/suppliers', label: t('procurement:tab.suppliers') },
        { to: '/procurement/settings', label: t('procurement:tab.settings'), permissions: ['procurement.approve'] },
      ]}
    />
  );
}
