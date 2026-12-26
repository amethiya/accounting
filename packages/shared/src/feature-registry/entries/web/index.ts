import { accountingEntries } from './accounting.js';
import { aiEntries } from './ai.js';
import { bankingEntries } from './banking.js';
import { booksTransferEntries } from './books-transfer.js';
import { expensesEntries } from './expenses.js';
import { fixedAssetsEntries } from './fixed-assets.js';
import { gstEntries } from './gst.js';
import { helpEntries } from './help.js';
import { homeEntries } from './home.js';
import { inventoryEntries } from './inventory.js';
import { jobWorkEntries } from './job-work.js';
import { leadsEntries } from './leads.js';
import { loansEntries } from './loans.js';
import { manufacturingEntries } from './manufacturing.js';
import { marketYardEntries } from './market-yard.js';
import { mastersEntries } from './masters.js';
import { moneyWatchEntries } from './money-watch.js';
import { multicurrencyEntries } from './multicurrency.js';
import { payrollEntries } from './payroll.js';
import { posEntries } from './pos.js';
import { practiceEntries } from './practice.js';
import { procurementEntries } from './procurement.js';
import { projectsEntries } from './projects.js';
import { purchasesEntries } from './purchases.js';
import { reportsFundsAndGstEntries } from './reports-funds-and-gst.js';
import { reportsEntries } from './reports.js';
import { salesEntries } from './sales.js';
import { settingsEntries } from './settings.js';
import { sharesEntries } from './shares.js';
import { statementEntries } from './statement.js';
import { tdsEntries } from './tds.js';
import { tradingAccountsEntries } from './trading-accounts.js';
import type { FeatureEntry, RouteExclusion } from '../../types.js';

export const WEB_FEATURES: FeatureEntry[] = [
  ...homeEntries,
  ...salesEntries,
  ...purchasesEntries,
  ...expensesEntries,
  ...bankingEntries,
  ...statementEntries,
  ...inventoryEntries,
  ...jobWorkEntries,
  ...marketYardEntries,
  ...sharesEntries,
  ...tradingAccountsEntries,
  ...accountingEntries,
  ...booksTransferEntries,
  ...mastersEntries,
  ...reportsEntries,
  ...reportsFundsAndGstEntries,
  ...gstEntries,
  ...tdsEntries,
  ...practiceEntries,
  ...settingsEntries,
  ...fixedAssetsEntries,
  ...loansEntries,
  ...moneyWatchEntries,
  ...leadsEntries,
  ...payrollEntries,
  ...projectsEntries,
  ...procurementEntries,
  ...manufacturingEntries,
  ...posEntries,
  ...multicurrencyEntries,
  ...aiEntries,
  ...helpEntries,
];

/** Web routes that are not feature screens. */
export const WEB_ROUTE_EXCLUSIONS: RouteExclusion[] = [
  { path: '/login', reason: 'Sign-in page, outside the app shell' },
  { path: '/forgot-password', reason: 'Asks for a password reset link before sign-in, public' },
  { path: '/reset-password', reason: 'Opened from the reset link in the email, public' },
  { path: '/accept-invite', reason: 'Invitation acceptance, public' },
  { path: '/shared/invoice', reason: 'Invoice opened from a shared link by a customer, public' },
  { path: '/outstanding', reason: 'Redirects to the first Outstanding tab the user may open; each tab has its own entry' },
  { path: '/__design', reason: 'Design-system gallery, developer only' },
];
