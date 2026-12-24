import { Plus, ShoppingCart } from 'lucide-react';
import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';

import { BILLS_PATH, DEBIT_NOTES_PATH, ORDERS_PATH, purchaseNewPath, usePurchaseDefaults } from '../../../entities/purchase-document/index.js';
import { usePurchaseTranslation } from '../../../shared/i18n/index.js';
import { usePageCopy } from '../../../shared/lib/page-copy.js';
import { Button, Can, PageHeader, TabNav, TabNavItem } from '../../../shared/ui/index.js';

/**
 * The Purchase section frame (T-1411 D1, restyled T-4008 D1): one `PageHeader` (icon, title, section description, the
 * tab's primary "New ..." action when permitted) with the sub-nav tabs. Bills always. Orders (T-1413, only when
 * `features.purchaseOrders` is on in `GET /purchase/defaults`) and Debit notes (T-1414, always). `/purchase` itself lands
 * on Bills. Entry and view routes (`/purchase/bills/new`, `/purchase/bills/:id`) sit outside the frame, as sales does.
 */
export function PurchaseLayout() {
  const { t } = usePurchaseTranslation();
  const { pathname } = useLocation();
  const page = usePageCopy({ title: t('purchase:layout.title'), description: t('purchase:layout.description') });
  // Fail closed: the Orders tab shows once the company's defaults have said purchase orders are on (T-1413 D1).
  const ordersOn = usePurchaseDefaults().data?.features.purchaseOrders === true;

  if (pathname === '/purchase' || pathname === '/purchase/') {
    return <Navigate to={BILLS_PATH} replace />;
  }

  // A debit note starts from a posted bill, so its tab offers "New bill" (as credit notes do in sales).
  const tabs = (
    [
      { path: BILLS_PATH, key: 'bills', show: true, newPath: purchaseNewPath('purchase_bill'), newKey: 'purchase:list.new' },
      { path: ORDERS_PATH, key: 'orders', show: ordersOn, newPath: purchaseNewPath('purchase_order'), newKey: 'purchase:order.list.new' },
      { path: DEBIT_NOTES_PATH, key: 'debitNotes', show: true, newPath: purchaseNewPath('purchase_bill'), newKey: 'purchase:list.new' },
      { path: '/purchase/small-suppliers', key: 'smallSuppliers', show: true, newPath: purchaseNewPath('purchase_bill'), newKey: 'purchase:list.new' },
    ] as const
  ).filter((tab) => tab.show);

  const current = tabs.find((tab) => pathname.startsWith(tab.path)) ?? tabs[0]!;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={ShoppingCart}
        title={page.title}
        description={page.description}
        primaryAction={
          <Can permission="purchase.create">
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
                <Link to={tab.path}>{t(`purchase:layout.tabs.${tab.key}`)}</Link>
              </TabNavItem>
            ))}
          </TabNav>
        }
      />
      <Outlet />
    </div>
  );
}
