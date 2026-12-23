import { useMemo } from 'react';

import type { NavFeatureGate, SpecialistGate } from './navTree.js';
import { useDocumentDefaults } from '../../entities/company-settings/index.js';
import { useExpenseDefaults } from '../../entities/expense/index.js';
import { usePurchaseDefaults } from '../../entities/purchase-document/index.js';
import { useSalesDefaults } from '../../entities/sales-document/index.js';
import { useInventorySummary } from '../../entities/stock/index.js';
import { modeOf } from '../../shared/hooks/useActingContext.js';
import { useSessionStore } from '../../shared/model/session.store.js';

/**
 * The feature gates of the nav tree (T-4004 D3). Each uses the same query and rule as the section
 * layout that shows or hides the equivalent tab, so the sidebar never offers a disabled feature.
 * A gate is `false` until its query has answered with the feature on: unknown or loading is hidden.
 * A query only runs when the session holds that module's view permission, so a role without it never
 * fires a request the server would refuse.
 */
export function useNavFeatureGates(): Partial<Record<NavFeatureGate, boolean>> {
  const permissions = useSessionStore((state) => state.permissions);
  // Company mode only: at firm / partner / platform level there is no company, and the server refuses these routes (403).
  const ready = useSessionStore(
    (state) =>
      state.status === 'authenticated' &&
      state.contextStatus === 'ready' &&
      // A single-assignment user has no acting context yet: the server resolves the company, so company mode alone is the test.
      modeOf(state.actingContext ?? state.resolvedContext) === 'company',
  );
  const has = (key: string) => ready && permissions.includes(key);

  // These three hooks read the company from the tenant context (`useCompanyKey`); they stay idle until a company is active.
  const sales = useSalesDefaults(undefined, has('sales.view'));
  const purchase = usePurchaseDefaults(undefined, has('purchase.view'));
  const expenses = useExpenseDefaults(undefined, has('expenses.view'));
  const inventory = useInventorySummary(ready && has('inventory.view'));
  const switches = useDocumentDefaults(ready);

  const specialist: Partial<Record<SpecialistGate, boolean>> = {};
  for (const feature of switches.data?.features ?? []) specialist[`module.${feature.key}` as SpecialistGate] = feature.enabled;

  const salesFeatures = has('sales.view') ? sales.data?.features : undefined;
  const purchaseFeatures = has('purchase.view') ? purchase.data?.features : undefined;
  const expenseFeatures = has('expenses.view') ? expenses.data?.features : undefined;
  const inventoryData = has('inventory.view') ? inventory.data : undefined;

  return {
    ...specialist,
    'sales.quotations': salesFeatures?.quotations === true,
    'sales.proformaInvoices': salesFeatures?.proformaInvoices === true,
    'sales.salesAgents': salesFeatures?.salesAgents === true,
    'sales.salesOrders': salesFeatures?.salesOrders === true,
    'sales.deliveryChallans': salesFeatures?.deliveryChallans === true,
    'sales.recurringInvoices': salesFeatures?.recurringInvoices === true,
    'purchase.purchaseOrders': purchaseFeatures?.purchaseOrders === true,
    'expenses.recurringExpenses': expenseFeatures?.recurringExpenses === true,
    'inventory.enabled': inventoryData?.inventoryEnabled === true,
    'inventory.multiGodown': inventoryData?.inventoryEnabled === true && inventoryData.multiGodown === true,
  };
}

/**
 * The same company-feature answers as `useNavFeatureGates`, but three-valued (T-4104 D3): `true` on,
 * `false` off, `undefined` while loading, not permitted or unknown. Feature search needs the
 * difference between "off" and "don't know yet"; the nav only needs "show or not". Same queries
 * (shared through the query cache) and the same fail-closed rule.
 */
export function useCompanyFeatureMap(): (key: string) => boolean | undefined {
  const permissions = useSessionStore((state) => state.permissions);
  const ready = useSessionStore(
    (state) =>
      state.status === 'authenticated' &&
      state.contextStatus === 'ready' &&
      modeOf(state.actingContext ?? state.resolvedContext) === 'company',
  );
  const has = (key: string) => ready && permissions.includes(key);

  const sales = useSalesDefaults(undefined, has('sales.view'));
  const purchase = usePurchaseDefaults(undefined, has('purchase.view'));
  const expenses = useExpenseDefaults(undefined, has('expenses.view'));
  const inventory = useInventorySummary(ready && has('inventory.view'));
  const switches = useDocumentDefaults(ready).data?.features;

  const salesF = has('sales.view') ? sales.data?.features : undefined;
  const purchaseF = has('purchase.view') ? purchase.data?.features : undefined;
  const expenseF = has('expenses.view') ? expenses.data?.features : undefined;
  const inv = has('inventory.view') ? inventory.data : undefined;

  const quotations = salesF?.quotations;
  const salesOrders = salesF?.salesOrders;
  const deliveryChallans = salesF?.deliveryChallans;
  const recurringInvoices = salesF?.recurringInvoices;
  const purchaseOrders = purchaseF?.purchaseOrders;
  const recurringExpenses = expenseF?.recurringExpenses;
  const inventoryEnabled = inv?.inventoryEnabled;
  const multiGodown = inv?.multiGodown;

  return useMemo(() => {
    const map: Record<string, boolean | undefined> = {
      // Every switch as the server reports it; the module answers below win where one exists.
      ...Object.fromEntries((switches ?? []).map((f) => [f.key, f.enabled])),
      quotations,
      sales_orders: salesOrders,
      delivery_challans: deliveryChallans,
      recurring_invoices: recurringInvoices,
      purchase_orders: purchaseOrders,
      recurring_expenses: recurringExpenses,
      inventory: inventoryEnabled,
      multi_godown: inventoryEnabled === undefined ? undefined : inventoryEnabled && multiGodown === true,
    };
    return (key: string) => map[key];
  }, [switches, quotations, salesOrders, deliveryChallans, recurringInvoices, purchaseOrders, recurringExpenses, inventoryEnabled, multiGodown]);
}
