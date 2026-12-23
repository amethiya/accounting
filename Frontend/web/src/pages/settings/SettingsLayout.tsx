import { Boxes, Building2, ChevronLeft, ChevronRight, ClipboardCheck, FileText, Hash, Languages, ListChecks, Printer, ScrollText, ShieldCheck, ToggleRight, UserCog, Users, Wallet } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';

import { useIsDesktop } from './useIsDesktop.js';
import { useSettingsSections } from './useSettingsSections.js';
import type { SettingsSectionKey } from './useSettingsSections.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { PageHeader, cn } from '../../shared/ui/index.js';

const ICONS: Record<SettingsSectionKey, LucideIcon> = {
  company: Building2,
  users: Users,
  roles: UserCog,
  access: ShieldCheck,
  documents: FileText,
  printing: Printer,
  review: ClipboardCheck,
  approvals: ListChecks,
  numbering: Hash,
  features: ToggleRight,
  inventory: Boxes,
  language: Languages,
  billing: Wallet,
  audit: ScrollText,
};

/**
 * The Settings area (T-0705 A, T-0706, T-0903 D1, T-4016 D1). Permission-shaped: each section needs
 * its own key, and Users and Access also need the server to have admitted the caller as the client
 * itself. From `lg` a left section nav (icon, label, one-line description) sits beside the content
 * and `/settings` redirects to the first visible section; below `lg` `/settings` is a page of its
 * own listing the sections with chevrons, and a section shows a back link to that list.
 */
export function SettingsLayout() {
  const { t } = useAppTranslation('shell');
  const { pathname } = useLocation();
  const desktop = useIsDesktop();
  const sections = useSettingsSections().filter((section) => section.show);
  const isIndex = pathname === '/settings' || pathname === '/settings/';

  if (isIndex && (desktop || sections.length === 0)) {
    const first = sections[0];
    return first ? <Navigate to={first.path} replace /> : <Navigate to="/" replace />;
  }

  if (isIndex) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title={t('settings.title')} description={t('settings.description')} />
        <nav aria-label={t('settings.nav.label')}>
          <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface">
            {sections.map((section) => {
              const Icon = ICONS[section.key];
              return (
                <li key={section.path}>
                  <Link to={section.path} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary-subtle text-primary">
                      <Icon aria-hidden="true" className="h-5 w-5" />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-sm font-medium text-text">{t(`settings.nav.${section.key}`)}</span>
                      <span className="text-xs text-text-muted">{t(`settings.desc.${section.key}`)}</span>
                    </span>
                    <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-text-subtle" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {desktop ? (
        <PageHeader title={t('settings.title')} description={t('settings.description')} />
      ) : (
        <Link to="/settings" className="inline-flex w-fit items-center gap-1 text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <ChevronLeft aria-hidden="true" className="h-4 w-4" />
          {t('settings.title')}
        </Link>
      )}
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[17rem_minmax(0,1fr)]">
        {desktop ? (
          <nav aria-label={t('settings.nav.label')} className="sticky top-4">
            <ul className="flex flex-col gap-1 rounded-lg border border-border bg-surface p-2">
              {sections.map((section) => {
                const Icon = ICONS[section.key];
                const active = pathname.startsWith(section.path);
                return (
                  <li key={section.path}>
                    <Link
                      to={section.path}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'flex items-start gap-3 rounded-md px-3 py-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        active ? 'bg-primary-subtle text-primary' : 'text-text hover:bg-surface-muted',
                      )}
                    >
                      <Icon aria-hidden="true" className={cn('mt-0.5 h-5 w-5 shrink-0', active ? 'text-primary' : 'text-text-muted')} />
                      <span className="flex min-w-0 flex-col">
                        <span className="text-sm font-medium">{t(`settings.nav.${section.key}`)}</span>
                        <span className={cn('text-xs', active ? 'text-primary' : 'text-text-muted')}>{t(`settings.desc.${section.key}`)}</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        ) : null}
        <div className="min-w-0">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
