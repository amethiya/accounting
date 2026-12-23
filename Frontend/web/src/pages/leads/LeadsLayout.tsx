import { Target } from 'lucide-react';

import { useLeadsTranslation } from '../../shared/i18n/index.js';
import { ModuleLayout } from '../../widgets/module-layout/index.js';

export function LeadsLayout() {
  const { t } = useLeadsTranslation();
  return (
    <ModuleLayout
      feature="crm"
      icon={Target}
      title={t('leads:page.title')}
      description={t('leads:page.description')}
      tabs={[
        { to: '/leads/board', label: t('leads:tab.board') },
        { to: '/leads/list', label: t('leads:tab.list') },
        { to: '/leads/follow-ups', label: t('leads:tab.followUps') },
        { to: '/leads/report', label: t('leads:tab.report') },
        { to: '/leads/stages', label: t('leads:tab.stages') },
      ]}
    />
  );
}
