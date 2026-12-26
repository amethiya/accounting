import { listTradingAccounts } from '../../shared/api/trading-accounts.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';

export const useTradingLines = () => useModuleQuery(['trading-accounts', 'list'], listTradingAccounts);
