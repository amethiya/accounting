import { Building2 } from 'lucide-react';

import { useAssetsTranslation } from '../../shared/i18n/index.js';
import { ModuleLayout } from '../../widgets/module-layout/index.js';

export function FixedAssetsLayout() {
  const { t } = useAssetsTranslation();
  return (
    <ModuleLayout
      feature="fixed_assets"
      icon={Building2}
      title={t('assets:page.title')}
      description={t('assets:page.description')}
      tabs={[
        { to: '/fixed-assets/register', label: t('assets:tab.register') },
        { to: '/fixed-assets/depreciation', label: t('assets:tab.depreciation') },
        { to: '/fixed-assets/categories', label: t('assets:tab.categories') },
        { to: '/fixed-assets/income-tax', label: t('assets:tab.tax') },
      ]}
    />
  );
}
