import { PROFIT_VIEW_KEYS } from '@books/shared';
import { TrendingUp } from 'lucide-react';

import { useSharesTranslation } from '../../shared/i18n/index.js';
import { ModuleLayout } from '../../widgets/module-layout/index.js';

export function SharesLayout() {
  const { t } = useSharesTranslation();
  return (
    <ModuleLayout
      feature="share_accounts"
      icon={TrendingUp}
      title={t('shares:page.title')}
      description={t('shares:page.description')}
      tabs={[
        { to: '/shares/holdings', label: t('shares:tab.holdings') },
        { to: '/shares/trades', label: t('shares:tab.trades') },
        { to: '/shares/gains', label: t('shares:tab.gains'), permissions: PROFIT_VIEW_KEYS },
        { to: '/shares/scrips', label: t('shares:tab.scrips') },
      ]}
    />
  );
}
