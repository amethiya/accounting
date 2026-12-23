import { Truck } from 'lucide-react';

import { useJobWorkTranslation } from '../../shared/i18n/index.js';
import { ModuleLayout } from '../../widgets/module-layout/index.js';

export function JobWorkLayout() {
  const { t } = useJobWorkTranslation();
  return (
    <ModuleLayout
      feature="job_work"
      icon={Truck}
      title={t('jobWork:page.title')}
      description={t('jobWork:page.description')}
      tabs={[
        { to: '/job-work/orders', label: t('jobWork:tab.orders') },
        { to: '/job-work/out', label: t('jobWork:tab.out') },
        { to: '/job-work/register', label: t('jobWork:tab.register') },
      ]}
    />
  );
}
