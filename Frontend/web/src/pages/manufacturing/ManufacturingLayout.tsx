import { Factory } from 'lucide-react';

import { useManufacturingTranslation } from '../../shared/i18n/index.js';
import { ModuleLayout } from '../../widgets/module-layout/index.js';

export function ManufacturingLayout() {
  const { t } = useManufacturingTranslation();
  return (
    <ModuleLayout
      feature="manufacturing"
      icon={Factory}
      title={t('manufacturing:page.title')}
      description={t('manufacturing:page.description')}
      tabs={[
        { to: '/manufacturing/orders', label: t('manufacturing:tab.orders') },
        { to: '/manufacturing/recipes', label: t('manufacturing:tab.recipes') },
        { to: '/manufacturing/report', label: t('manufacturing:tab.report') },
      ]}
    />
  );
}
