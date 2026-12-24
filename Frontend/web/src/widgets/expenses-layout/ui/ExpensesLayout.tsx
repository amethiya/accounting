import { Plus, Receipt } from 'lucide-react';
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';

import { EXPENSES_PATH, EXPENSE_LIST_PATH, NEW_EXPENSE_PATH, NEW_RECURRING_EXPENSE_PATH, RECURRING_EXPENSES_PATH, useExpenseDefaults } from '../../../entities/expense/index.js';
import { RECEIPTS_PATH, newExpenseFromReceiptPath } from '../../../entities/expense-receipt/index.js';
import { ScanReceiptButton } from '../../../features/upload-expense-receipt/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { useExpensesTranslation } from '../../../shared/i18n/index.js';
import { usePageCopy } from '../../../shared/lib/page-copy.js';
import { Button, Can, PageHeader, TabNav, TabNavItem } from '../../../shared/ui/index.js';

/**
 * The Expenses section frame (T-1511 D1, restyled T-4009 D1): one `PageHeader` (icon, title, description, the primary
 * "Record expense" and the secondary "Upload receipt", each only when permitted; on the Recurring tab the one primary is "New recurring expense") with the sub-nav tabs. Expenses and
 * Receipts (T-1512, both under `expenses.view`); Recurring (T-1513, only when `features.recurringExpenses` is on in
 * `GET /expenses/defaults`, else a hint for `settings.edit` holders). `/expenses` itself lands on the list. Entry and
 * view routes sit outside the frame.
 */
export function ExpensesLayout() {
  const { t } = useExpensesTranslation();
  const { pathname } = useLocation();
  const page = usePageCopy({ title: t('expenses:layout.title'), description: t('expenses:layout.description') });
  const navigate = useNavigate();
  const features = useExpenseDefaults().data?.features;
  const canEditSettings = usePermission('settings.edit');
  if (pathname === EXPENSES_PATH || pathname === `${EXPENSES_PATH}/`) return <Navigate to={EXPENSE_LIST_PATH} replace />;
  const tabs = (
    [
      { path: EXPENSE_LIST_PATH, key: 'expenses', show: true },
      { path: RECEIPTS_PATH, key: 'receipts', show: true },
      // Fail closed: the tab shows only once the company's defaults say the feature is on.
      { path: RECURRING_EXPENSES_PATH, key: 'recurring', show: features?.recurringExpenses === true },
    ] as const
  ).filter((tab) => tab.show);
  // Feature off: a holder of `settings.edit` is pointed at the switch (T-1513 D1); everyone else sees nothing.
  const onRecurring = pathname.startsWith(RECURRING_EXPENSES_PATH);
  const showHint = features !== undefined && !features.recurringExpenses && canEditSettings;
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={Receipt}
        title={page.title}
        description={page.description}
        secondaryActions={onRecurring ? undefined : <ScanReceiptButton onUploaded={(receipt) => void navigate(newExpenseFromReceiptPath(receipt.id))} />}
        primaryAction={
          <Can permission="expenses.create">
            <Button asChild>
              <Link to={onRecurring ? NEW_RECURRING_EXPENSE_PATH : NEW_EXPENSE_PATH}>
                <Plus aria-hidden="true" className="h-4 w-4" />
                {onRecurring ? t('expenses:recurring.list.new') : t('expenses:layout.record')}
              </Link>
            </Button>
          </Can>
        }
        tabs={
          <TabNav>
            {tabs.map((tab) => (
              <TabNavItem key={tab.path} asChild active={pathname.startsWith(tab.path)}>
                <Link to={tab.path}>{t(`expenses:layout.tabs.${tab.key}`)}</Link>
              </TabNavItem>
            ))}
          </TabNav>
        }
      />
      {showHint ? (
        <p className="text-sm text-text-muted" data-testid="recurring-feature-hint">
          {t('expenses:recurring.featureOff')}{' '}
          <Link to="/settings/features" className="font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {t('expenses:recurring.featureOffLink')}
          </Link>
        </p>
      ) : null}
      <Outlet />
    </div>
  );
}
