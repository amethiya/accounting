import { Plus, Receipt } from 'lucide-react';
import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';

import { useIsHouseCompany } from '../../../entities/billing/index.js';
import { AGENTS_PATH, CLIENT_FEES_PATH, CREDIT_NOTES_PATH, INVOICES_PATH, NEW_INVOICE_PATH, NEW_RECURRING_PATH, RECURRING_PATH, salesListPath, salesNewPath, useSalesDefaults } from '../../../entities/sales-document/index.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { usePageCopy } from '../../../shared/lib/page-copy.js';
import { Button, Can, PageHeader, TabNav, TabNavItem } from '../../../shared/ui/index.js';

/**
 * The Sales section frame (T-1311 D1): header and sub-nav tabs. Invoices always; Quotations, Orders and Challans (T-1312)
 * each only when its feature is on in `GET /sales/defaults` (`features`, read with `useSalesDefaults`). Credit notes (T-1313) always, next to Invoices; Recurring only when `recurringInvoices` is on. `/sales` itself lands on Invoices. Entry
 * and view routes (`/sales/invoices/new`, `/sales/invoices/:id`) sit outside the frame, as the voucher pages do.
 */
export function SalesLayout() {
  const { t } = useAppTranslation(['sales', 'shell']);
  const page = usePageCopy({ title: t('sales:layout.title'), description: t('shell:nav.sections.sales.description') });
  const { pathname } = useLocation();
  const features = useSalesDefaults().data?.features;
  const isHouseCompany = useIsHouseCompany();

  if (pathname === '/sales' || pathname === '/sales/') {
    return <Navigate to={INVOICES_PATH} replace />;
  }

  // A tab shows only when its feature is on in `GET /sales/defaults`; until that answers, only Invoices (fail closed).
  const tabs = (
    [
      { path: INVOICES_PATH, key: 'invoices', show: true, newPath: NEW_INVOICE_PATH, newKey: 'sales:list.new' },
      { path: salesListPath('quotation'), key: 'quotations', show: features?.quotations === true, newPath: salesNewPath('quotation'), newKey: 'sales:quotation.list.new' },
      { path: salesListPath('proforma_invoice'), key: 'proformas', show: features?.proformaInvoices === true, newPath: salesNewPath('proforma_invoice'), newKey: 'sales:proforma.list.new' },
      { path: salesListPath('sales_order'), key: 'orders', show: features?.salesOrders === true, newPath: salesNewPath('sales_order'), newKey: 'sales:order.list.new' },
      { path: salesListPath('delivery_challan'), key: 'challans', show: features?.deliveryChallans === true, newPath: salesNewPath('delivery_challan'), newKey: 'sales:challan.list.new' },
      // A credit note starts from a posted invoice, so its tab offers "New invoice".
      { path: CREDIT_NOTES_PATH, key: 'creditNotes', show: true, newPath: NEW_INVOICE_PATH, newKey: 'sales:list.new' },
      { path: RECURRING_PATH, key: 'recurring', show: features?.recurringInvoices === true, newPath: NEW_RECURRING_PATH, newKey: 'sales:recurring.list.new' },
      { path: AGENTS_PATH, key: 'agents', show: features?.salesAgents === true, newPath: `${AGENTS_PATH}?new=1`, newKey: 'sales:agents.add' },
      // Only a partner's own company bills its clients' plan fees (M43).
      { path: CLIENT_FEES_PATH, key: 'clientFees', show: isHouseCompany, newPath: NEW_INVOICE_PATH, newKey: 'sales:list.new' },
    ] as const
  ).filter((tab) => tab.show);

  const current = tabs.find((tab) => pathname.startsWith(tab.path)) ?? tabs[0]!;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={Receipt}
        title={page.title}
        description={page.description}
        primaryAction={
          <Can permission="sales.create">
            <Button asChild>
              <Link to={current.newPath}>
                <Plus aria-hidden="true" className="h-4 w-4" />
                {t(current.newKey)}
              </Link>
            </Button>
          </Can>
        }
        tabs={
          <TabNav>
            {tabs.map((tab) => (
              <TabNavItem key={tab.path} asChild active={pathname.startsWith(tab.path)}>
                <Link to={tab.path}>{t(`sales:layout.tabs.${tab.key}`)}</Link>
              </TabNavItem>
            ))}
          </TabNav>
        }
      />
      <Outlet />
    </div>
  );
}
