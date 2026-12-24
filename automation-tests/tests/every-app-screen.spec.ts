import { APP_SCREENS, opens } from '../support/every-screen.ts';
import { test, useCompany } from '../support/test.ts';

test.describe('Every screen of the app opens', () => {
  test.describe.configure({ mode: 'parallel' });
  const ALL = ['quotations', 'sales_orders', 'delivery_challans', 'recurring_invoices', 'purchase_orders', 'recurring_expenses', 'inventory', 'multi_godown', 'fixed_assets', 'loans', 'crm', 'payroll', 'projects', 'procurement', 'manufacturing', 'pos', 'multi_currency'];
  useCompany({ features: ALL });
  for (const [path, name] of APP_SCREENS) {
    test(`${name} (${path})`, async ({ page }) => opens(page, path));
  }
});
