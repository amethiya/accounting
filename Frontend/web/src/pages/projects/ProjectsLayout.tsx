import { PROFIT_FIGURE_KEYS } from '@books/shared';
import { FolderKanban } from 'lucide-react';

import { useAllPermissions } from '../../shared/hooks/useAllPermissions.js';
import { useProjectsTranslation } from '../../shared/i18n/index.js';
import { ModuleLayout } from '../../widgets/module-layout/index.js';

export function ProjectsLayout() {
  const { t } = useProjectsTranslation();
  const seesProfit = useAllPermissions(PROFIT_FIGURE_KEYS);
  return (
    <ModuleLayout
      feature="projects"
      icon={FolderKanban}
      title={t('projects:page.title')}
      description={t('projects:page.description')}
      tabs={[
        { to: '/projects/list', label: t('projects:tab.list') },
        { to: '/projects/time', label: t('projects:tab.time') },
        { to: '/projects/people', label: t('projects:tab.people') },
        ...(seesProfit ? [{ to: '/projects/profit', label: t('projects:tab.profit') }] : []),
        { to: '/projects/hours', label: t('projects:tab.hours') },
      ]}
    />
  );
}
