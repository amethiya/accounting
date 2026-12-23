import { ListTodo } from 'lucide-react';
import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';

import { PRACTICE_TASKS_PATH, PRACTICE_TASK_CLIENTS_PATH, PRACTICE_TASK_REPEATING_PATH, useTaskSummary } from '../../entities/firm-task/index.js';
import { useTasksTranslation } from '../../shared/i18n/index.js';
import { usePageCopy } from '../../shared/lib/page-copy.js';
import { PageContainer, PageHeader, TabNav, TabNavItem } from '../../shared/ui/index.js';

/** The Tasks frame (T-2611): one header and three tabs. "Repeating work" shows only to people the server lets manage it. */
export function TasksLayout() {
  const { t } = useTasksTranslation();
  const page = usePageCopy({ title: t('tasks:page.title'), description: t('tasks:page.description') });
  const pathname = useLocation().pathname.replace(/\/+$/, '');
  const summary = useTaskSummary();
  const canRepeat = summary.data?.can.manageRepeating === true;

  if (pathname === PRACTICE_TASK_REPEATING_PATH && summary.data && !canRepeat) return <Navigate to={PRACTICE_TASKS_PATH} replace />;

  const tabs = [
    { path: PRACTICE_TASKS_PATH, key: 'tasks' as const, show: true },
    { path: PRACTICE_TASK_CLIENTS_PATH, key: 'clients' as const, show: true },
    { path: PRACTICE_TASK_REPEATING_PATH, key: 'repeating' as const, show: canRepeat },
  ].filter((tab) => tab.show);

  return (
    <PageContainer width="wide">
      <PageHeader
        title={page.title}
        description={page.description}
        icon={ListTodo}
        tabs={
          <TabNav aria-label={t('tasks:page.title')}>
            {tabs.map((tab) => (
              <TabNavItem key={tab.path} asChild active={pathname === tab.path}>
                <Link to={tab.path}>{t(`tasks:tab.${tab.key}`)}</Link>
              </TabNavItem>
            ))}
          </TabNav>
        }
      />
      <Outlet />
    </PageContainer>
  );
}
