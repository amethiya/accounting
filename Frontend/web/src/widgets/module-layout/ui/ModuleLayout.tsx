import type { CompanyFeatureKey } from '@books/shared';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';

import { useDocumentDefaults } from '../../../entities/company-settings/index.js';
import { useAllPermissions } from '../../../shared/hooks/useAllPermissions.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { usePageCopy } from '../../../shared/lib/page-copy.js';
import { Button, EmptyState, PageHeader, Skeleton, TabNav, TabNavItem } from '../../../shared/ui/index.js';

export interface ModuleTab {
  to: string;
  label: string;
  /** Every key the tab's screen needs. */
  permissions?: readonly string[] | undefined;
}

export interface ModuleLayoutProps {
  feature: CompanyFeatureKey;
  icon: LucideIcon;
  title: string;
  description: string;
  tabs: ModuleTab[];
  actions?: ReactNode;
}

function Tab({ tab, active }: { tab: ModuleTab; active: boolean }) {
  const allowed = useAllPermissions(tab.permissions ?? []);
  if (tab.permissions && !allowed) return null;
  return (
    <TabNavItem asChild active={active}>
      <Link to={tab.to} aria-current={active ? 'page' : undefined}>
        {tab.label}
      </Link>
    </TabNavItem>
  );
}

/**
 * The frame of one specialist feature: header, tabs and the open screen. When the company has the feature switched off,
 * a direct link shows how to turn it on instead of an error (the server refuses the calls either way).
 */
export function ModuleLayout({ feature, icon, title, description, tabs, actions }: ModuleLayoutProps) {
  const { t } = useAppTranslation('common');
  const { pathname } = useLocation();
  const page = usePageCopy({ title, description });
  const defaults = useDocumentDefaults();
  const canEditSettings = usePermission('settings.edit');

  if (defaults.isPending) return <Skeleton className="h-24 w-full" />;
  if (defaults.data && defaults.data.features.find((f) => f.key === feature)?.enabled !== true) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader icon={icon} title={page.title} description={page.description} />
        <EmptyState
          icon={icon}
          title={t('record.disabledTitle', { name: title })}
          description={t('record.disabledBody')}
          action={
            canEditSettings ? (
              <Button asChild>
                <Link to="/settings/features">{t('record.openFeatures')}</Link>
              </Button>
            ) : undefined
          }
        />
      </div>
    );
  }

  const matches = (tab: ModuleTab) => pathname === tab.to || pathname.startsWith(`${tab.to}/`);
  const active = tabs.filter(matches).sort((a, b) => b.to.length - a.to.length)[0];
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={icon}
        title={page.title}
        description={page.description}
        {...(actions ? { actions } : {})}
        {...(tabs.length > 1
          ? {
              tabs: (
                <TabNav aria-label={title}>
                  {tabs.map((tab) => (
                    <Tab key={tab.to} tab={tab} active={tab === active} />
                  ))}
                </TabNav>
              ),
            }
          : {})}
      />
      <Outlet />
    </div>
  );
}
