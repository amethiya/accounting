import { Store } from 'lucide-react';

import { usePosTranslation } from '../../shared/i18n/index.js';
import { ModuleLayout } from '../../widgets/module-layout/index.js';

export function PosLayout() {
  const { t } = usePosTranslation();
  return (
    <ModuleLayout
      feature="pos"
      icon={Store}
      title={t('pos:page.title')}
      description={t('pos:page.description')}
      tabs={[
        { to: '/pos/counter', label: t('pos:tab.counter'), permissions: ['pos.create'] },
        { to: '/pos/sales', label: t('pos:tab.sales') },
        { to: '/pos/shifts', label: t('pos:tab.shifts') },
        { to: '/pos/report', label: t('pos:tab.report'), permissions: ['pos.export'] },
        { to: '/pos/settings', label: t('pos:tab.settings'), permissions: ['pos.approve'] },
      ]}
    />
  );
}
