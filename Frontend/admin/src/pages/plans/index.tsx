import { MyPlanPage } from './MyPlanPage.js';
import { PlanListPage } from './PlanListPage.js';
import { useSessionStore } from '../../shared/model/session.store.js';

export { BillingSettingsPage } from './BillingSettingsPage.js';
export { BillsPage } from './BillsPage.js';
export { CustomerDetailPage } from './CustomerDetailPage.js';
export { CustomersPage } from './CustomersPage.js';
export { PlanEditorPage } from './PlanEditorPage.js';

/** `/plans`: the seller's list for platform staff, "my plan" for a partner. */
export function PlansPage() {
  const isPartner = useSessionStore((s) => s.defaultScope?.scopeType === 'partner');
  return isPartner ? <MyPlanPage /> : <PlanListPage />;
}
