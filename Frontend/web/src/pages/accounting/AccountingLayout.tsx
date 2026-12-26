import { PROFIT_FIGURE_KEYS } from '@books/shared';
import { BookOpen, ChevronDown, Plus } from 'lucide-react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';

import { useAiStatus } from '../../entities/ai/index.js';
import { MANUAL_TYPES } from '../../entities/voucher/index.js';
import { useAllPermissions } from '../../shared/hooks/useAllPermissions.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { enumLabel, useAccountingTranslation } from '../../shared/i18n/index.js';
import { usePageCopy } from '../../shared/lib/page-copy.js';
import {
  Button,
  Can,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  PageHeader,
  TabNav,
  TabNavItem,
} from '../../shared/ui/index.js';

/**
 * The Accounting section frame (T-0805 / T-0806 D6, restyled T-4013 D1): header with the one primary
 * action ("New voucher", on the vouchers list only) and the sub-navigation tabs. Permission-shaped:
 * Vouchers and Settings need `accounting.view` (the whole area does); Day book, Ledgers and Trial
 * balance need `reports.view` plus the profit-figure keys and are hidden without it, so an operator never sees a profit figure.
 */
export function AccountingLayout() {
  const { t } = useAccountingTranslation();
  const page = usePageCopy({ title: t('accounting:page.title'), description: t('accounting:page.description') });
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const canReports = usePermission('reports.view');
  const ai = useAiStatus();
  const canProfitFigures = useAllPermissions(PROFIT_FIGURE_KEYS);

  const tabs = [
    { path: '/accounting/vouchers', key: 'vouchers', show: true },
    { path: '/accounting/memos', key: 'memos', show: true },
    { path: '/accounting/day-book', key: 'dayBook', show: canReports },
    { path: '/accounting/ledgers', key: 'ledgers', show: canReports && canProfitFigures },
    { path: '/accounting/trial-balance', key: 'trialBalance', show: canReports && canProfitFigures },
    { path: '/accounting/books-check', key: 'booksCheck', show: canReports && ai.shown },
    { path: '/accounting/year-end', key: 'yearEnd', show: true },
    { path: '/accounting/settings', key: 'settings', show: true },
  ] as const;

  const onVouchers = pathname === '/accounting/vouchers' || pathname === '/accounting/vouchers/';

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={BookOpen}
        title={page.title}
        description={page.description}
        {...(onVouchers
          ? {
              primaryAction: (
                <Can permission="accounting.create">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button type="button">
                        <Plus aria-hidden="true" className="h-4 w-4" />
                        {t('accounting:list.new')}
                        <ChevronDown aria-hidden="true" className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {MANUAL_TYPES.map((v) => (
                        <DropdownMenuItem key={v} onSelect={() => void navigate(`/accounting/vouchers/new?type=${v}`)}>
                          {enumLabel(t, 'voucherType', v)}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </Can>
              ),
            }
          : {})}
        tabs={
          <nav aria-label={t('accounting:nav.label')}>
            <TabNav>
              {tabs
                .filter((tab) => tab.show)
                .map((tab) => (
                  <TabNavItem key={tab.path} asChild active={pathname.startsWith(tab.path)}>
                    <Link to={tab.path}>{t(`accounting:nav.tab.${tab.key}`)}</Link>
                  </TabNavItem>
                ))}
            </TabNav>
          </nav>
        }
      />
      <Outlet />
    </div>
  );
}
