import { HandCoins } from 'lucide-react';

import { useLoansTranslation } from '../../shared/i18n/index.js';
import { ModuleLayout } from '../../widgets/module-layout/index.js';

export function LoansLayout() {
  const { t } = useLoansTranslation();
  return (
    <ModuleLayout
      feature="loans"
      icon={HandCoins}
      title={t('loans:page.title')}
      description={t('loans:page.description')}
      tabs={[
        { to: '/loans/list', label: t('loans:tab.loans') },
        { to: '/loans/due', label: t('loans:tab.due') },
        { to: '/loans/interest', label: t('loans:tab.interest') },
      ]}
    />
  );
}
