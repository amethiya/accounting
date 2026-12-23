import { Plus, Target } from 'lucide-react';
import { Link, Outlet, useLocation } from 'react-router-dom';

import { useBudgetsTranslation } from '../../shared/i18n/index.js';
import { usePageCopy } from '../../shared/lib/page-copy.js';
import { Button, Can, PageHeader, TabNav, TabNavItem } from '../../shared/ui/index.js';

/** The Budgets frame (M21): the list of budgets and the figures per cost centre. */
export function BudgetsLayout() {
  const { t } = useBudgetsTranslation();
  const page = usePageCopy({ title: t('budgets:page.title'), description: t('budgets:page.description') });
  const { pathname } = useLocation();
  const onCentres = pathname.startsWith('/budgets/cost-centres');
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={Target}
        title={page.title}
        description={page.description}
        primaryAction={
          onCentres ? null : (
            <Can permission="budgets.create">
              <Button asChild>
                <Link to="/budgets/new">
                  <Plus aria-hidden="true" className="h-4 w-4" />
                  {t('budgets:list.new')}
                </Link>
              </Button>
            </Can>
          )
        }
        tabs={
          <nav aria-label={t('budgets:page.title')}>
            <TabNav>
              <TabNavItem asChild active={!onCentres}>
                <Link to="/budgets">{t('budgets:tab.budgets')}</Link>
              </TabNavItem>
              <TabNavItem asChild active={onCentres}>
                <Link to="/budgets/cost-centres">{t('budgets:tab.costCentres')}</Link>
              </TabNavItem>
            </TabNav>
          </nav>
        }
      />
      <Outlet />
    </div>
  );
}
