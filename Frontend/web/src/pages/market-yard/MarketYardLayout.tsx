import { Wheat } from 'lucide-react';

import { useMarketYardTranslation } from '../../shared/i18n/index.js';
import { ModuleLayout } from '../../widgets/module-layout/index.js';

export function MarketYardLayout() {
  const { t } = useMarketYardTranslation();
  return (
    <ModuleLayout
      feature="market_yard"
      icon={Wheat}
      title={t('marketYard:page.title')}
      description={t('marketYard:page.description')}
      tabs={[
        { to: '/market-yard/lots', label: t('marketYard:tab.lots') },
        { to: '/market-yard/to-bill', label: t('marketYard:tab.toBill') },
        { to: '/market-yard/bills', label: t('marketYard:tab.bills') },
        { to: '/market-yard/register', label: t('marketYard:tab.register') },
        { to: '/market-yard/charges', label: t('marketYard:tab.charges') },
      ]}
    />
  );
}
