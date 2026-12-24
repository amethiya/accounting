import { Globe } from 'lucide-react';

import { useFxTranslation } from '../../shared/i18n/index.js';
import { ModuleLayout } from '../../widgets/module-layout/index.js';

export function FxLayout() {
  const { t } = useFxTranslation();
  return (
    <ModuleLayout
      feature="multi_currency"
      icon={Globe}
      title={t('multicurrency:page.title')}
      description={t('multicurrency:page.description')}
      tabs={[
        { to: '/multicurrency/documents', label: t('multicurrency:tab.documents') },
        { to: '/multicurrency/outstanding', label: t('multicurrency:tab.outstanding') },
        { to: '/multicurrency/gains', label: t('multicurrency:tab.gains'), permissions: ['multicurrency.export'] },
        { to: '/multicurrency/exports', label: t('multicurrency:tab.exports'), permissions: ['multicurrency.export'] },
        { to: '/multicurrency/rates', label: t('multicurrency:tab.rates') },
      ]}
    />
  );
}
