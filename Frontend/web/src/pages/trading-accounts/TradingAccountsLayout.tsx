import { PROFIT_VIEW_KEYS } from '@books/shared';
import { Split } from 'lucide-react';

import { useTradingAccountsTranslation } from '../../shared/i18n/index.js';
import { ModuleLayout } from '../../widgets/module-layout/index.js';

export function TradingAccountsLayout() {
  const { t } = useTradingAccountsTranslation();
  return (
    <ModuleLayout
      feature="trading_accounts"
      icon={Split}
      title={t('tradingAccounts:page.title')}
      description={t('tradingAccounts:page.description')}
      tabs={[
        { to: '/trading-accounts/report', label: t('tradingAccounts:tab.report'), permissions: PROFIT_VIEW_KEYS },
        { to: '/trading-accounts/lines', label: t('tradingAccounts:tab.lines') },
        { to: '/trading-accounts/items', label: t('tradingAccounts:tab.items') },
        { to: '/trading-accounts/ledgers', label: t('tradingAccounts:tab.ledgers') },
      ]}
    />
  );
}
