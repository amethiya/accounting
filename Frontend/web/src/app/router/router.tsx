import { PROFIT_FIGURE_KEYS } from '@books/shared';
import { lazy, Suspense } from 'react';
import type { ComponentType, LazyExoticComponent } from 'react';
import { createBrowserRouter, Navigate, Outlet, RouterProvider } from 'react-router-dom';

import { companyPages } from './companyPages.js';
import { RequireAnyPermission } from './RequireAnyPermission.js';
import { RequireAuth } from './RequireAuth.js';
import { RequireMode } from './RequireMode.js';
import { RequirePermission } from './RequirePermission.js';
import { AcceptInvitePage } from '../../pages/accept-invite/index.js';
import { DashboardPage } from '../../pages/dashboard/DashboardPage.js';
import { LoginPage } from '../../pages/login/LoginPage.js';
import { NotFoundPage } from '../../pages/not-found/NotFoundPage.js';
import { ForgotPasswordPage, ResetPasswordPage } from '../../pages/reset-password/index.js';
import { APPROVAL_PERMISSIONS, AppShell, SUBMISSION_PERMISSIONS } from '../../widgets/app-shell/index.js';

/**
 * Route-level code splitting (T-4219 D1): every area's pages and layouts load on demand, one chunk
 * per page barrel. Login, accept-invite, the app shell and the dashboard stay eager. The names are
 * unchanged, so the route objects below keep their literal shape for the registry coverage check.
 */
/** One lazy page: `key` is the named export of the area barrel the loader returns. */
function page<M extends Record<string, unknown>, K extends keyof M & string>(
  load: () => Promise<M>,
  key: K,
): LazyExoticComponent<M[K] extends ComponentType<infer P> ? ComponentType<P> : never> {
  return lazy(() => load().then((m) => ({ default: m[key] as never })));
}
const loadAccounting = () => import('../../pages/accounting/index.js');
const loadNotifications = () => import('../../pages/notifications/index.js');
const loadApprovals = () => import('../../pages/approvals/index.js');
const loadApprovalsItem = () => import('../../pages/approvals-item/index.js');
const loadAssistant = () => import('../../pages/assistant/index.js');
const loadBudgets = () => import('../../pages/budgets/index.js');
const loadGroupReports = () => import('../../pages/group-reports/index.js');
const loadBankingCheques = () => import('../../pages/banking-cheques/index.js');
const loadBankingContras = () => import('../../pages/banking-contras/index.js');
const loadBankingDocument = () => import('../../pages/banking-document/index.js');
const loadBankingOnAccount = () => import('../../pages/banking-on-account/index.js');
const loadBankingPayments = () => import('../../pages/banking-payments/index.js');
const loadBankingReceipts = () => import('../../pages/banking-receipts/index.js');
const loadBankingReconciliation = () => import('../../pages/banking-reconciliation/index.js');
const loadBankingReconciliationAccount = () => import('../../pages/banking-reconciliation-account/index.js');
const loadExpense = () => import('../../pages/expense/index.js');
const loadExpenseReceipts = () => import('../../pages/expense-receipts/index.js');
const loadExpenseRecurring = () => import('../../pages/expense-recurring/index.js');
const loadExpenseRecurringList = () => import('../../pages/expense-recurring-list/index.js');
const loadExpenses = () => import('../../pages/expenses/index.js');
const loadFeatureDirectory = () => import('../../pages/feature-directory/index.js');
const loadInventory = () => import('../../pages/inventory/index.js');
const loadMasters = () => import('../../pages/masters/index.js');
const loadPracticeClients = () => import('../../pages/practice-clients/index.js');
const loadPracticeOverview = () => import('../../pages/practice-overview/index.js');
const loadPracticeStatements = () => import('../../pages/practice-statements/index.js');
const loadPracticeFees = () => import('../../pages/practice-fees/index.js');
const loadPracticeGst = () => import('../../pages/practice-gst/index.js');
const loadPracticeGstAnnual = () => import('../../pages/practice-gst-annual/index.js');
const loadPracticeReview = () => import('../../pages/practice-review/index.js');
const loadPracticeRequests = () => import('../../pages/practice-requests/index.js');
const loadPracticeReviewItem = () => import('../../pages/practice-review-item/index.js');
const loadPracticeYearEnd = () => import('../../pages/practice-year-end/index.js');
const loadPracticeTasks = () => import('../../pages/practice-tasks/index.js');
const loadPracticeRoles = () => import('../../pages/practice-roles/index.js');
const loadPracticeTeam = () => import('../../pages/practice-team/index.js');
const loadPracticeActivity = () => import('../../pages/practice-activity/index.js');
const loadPurchaseBill = () => import('../../pages/purchase-bill/index.js');
const loadPurchaseBills = () => import('../../pages/purchase-bills/index.js');
const loadPurchaseDebitNote = () => import('../../pages/purchase-debit-note/index.js');
const loadPurchaseDebitNotes = () => import('../../pages/purchase-debit-notes/index.js');
const loadPurchaseOrder = () => import('../../pages/purchase-order/index.js');
const loadPurchaseOrders = () => import('../../pages/purchase-orders/index.js');
const loadReports = () => import('../../pages/reports/index.js');
const loadSalesClientFees = () => import('../../pages/sales-client-fees/index.js');
const loadSharedInvoice = () => import('../../pages/shared-invoice/index.js');
const loadSalesCreditNote = () => import('../../pages/sales-credit-note/index.js');
const loadSalesCreditNotes = () => import('../../pages/sales-credit-notes/index.js');
const loadSalesDocuments = () => import('../../pages/sales-documents/index.js');
const loadSalesAgents = () => import('../../pages/sales-agents/index.js');
const loadSalesInvoice = () => import('../../pages/sales-invoice/index.js');
const loadSalesPackingList = () => import('../../pages/sales-packing-list/index.js');
const loadSalesInvoices = () => import('../../pages/sales-invoices/index.js');
const loadSalesRecurring = () => import('../../pages/sales-recurring/index.js');
const loadSettings = () => import('../../pages/settings/index.js');
const loadSettingsAccess = () => import('../../pages/settings-access/index.js');
const loadSettingsAudit = () => import('../../pages/settings-audit/index.js');
const loadTds = () => import('../../pages/tds/index.js');
const loadBookImports = () => import('../../pages/book-imports/index.js');
const loadBooksExport = () => import('../../pages/books-export/index.js');
const loadGst = () => import('../../pages/gst/index.js');
const loadGstGstr1 = () => import('../../pages/gst-gstr1/index.js');
const loadGstGstr3b = () => import('../../pages/gst-gstr3b/index.js');
const loadGstGstr2b = () => import('../../pages/gst-gstr2b/index.js');
const loadEinvoices = () => import('../../pages/einvoices/index.js');
const loadEwayBills = () => import('../../pages/eway-bills/index.js');
const loadGstAdvances = () => import('../../pages/gst-advances/index.js');
const loadGstHsnSummary = () => import('../../pages/gst-hsn-summary/index.js');
const loadSettingsBilling = () => import('../../pages/settings-billing/index.js');
const loadSettingsRefer = () => import('../../pages/settings-refer/index.js');
const loadSettingsCompany = () => import('../../pages/settings-company/index.js');
const loadSettingsRoles = () => import('../../pages/settings-roles/index.js');
const loadSettingsUsers = () => import('../../pages/settings-users/index.js');
const loadFixedAssets = () => import('../../pages/fixed-assets/index.js');
const loadSmallSuppliers = () => import('../../pages/small-suppliers/index.js');
const loadNotices = () => import('../../pages/notices/index.js');
const loadPracticeNotices = () => import('../../pages/practice-notices/index.js');
const loadCashPlan = () => import('../../pages/cash-plan/index.js');
const loadLoans = () => import('../../pages/loans/index.js');
const loadLeads = () => import('../../pages/leads/index.js');
const loadPayroll = () => import('../../pages/payroll/index.js');
const loadProjects = () => import('../../pages/projects/index.js');
const loadProcurement = () => import('../../pages/procurement/index.js');
const loadJobWork = () => import('../../pages/job-work/index.js');
const loadMarketYard = () => import('../../pages/market-yard/index.js');
const loadShares = () => import('../../pages/shares/index.js');
const loadTradingAccounts = () => import('../../pages/trading-accounts/index.js');
const loadManufacturing = () => import('../../pages/manufacturing/index.js');
const loadPos = () => import('../../pages/pos/index.js');
const loadFx = () => import('../../pages/multicurrency/index.js');
const loadStatement = () => import('../../pages/statement/index.js');
const loadPapers = () => import('../../pages/papers/index.js');
const loadSignOffs = () => import('../../pages/sign-offs/index.js');
const loadPracticePapers = () => import('../../pages/practice-papers/index.js');
const loadFiles = () => import('../../pages/files/index.js');
const loadRequests = () => import('../../pages/requests/index.js');
const loadSubmissions = () => import('../../pages/submissions/index.js');
const loadBankingChequeLayout = () => import('../../pages/banking-cheque-layout/index.js');
const loadBankingSmallBalances = () => import('../../pages/banking-small-balances/index.js');
const loadBankingLayout = () => import('../../widgets/banking-layout/index.js');
const loadExpensesLayout = () => import('../../widgets/expenses-layout/index.js');
const loadPurchaseLayout = () => import('../../widgets/purchase-layout/index.js');
const loadSalesLayout = () => import('../../widgets/sales-layout/index.js');
const FixedAssetsLayout = page(loadFixedAssets, 'FixedAssetsLayout');
const AssetsPage = page(loadFixedAssets, 'AssetsPage');
const AssetPage = page(loadFixedAssets, 'AssetPage');
const DepreciationPage = page(loadFixedAssets, 'DepreciationPage');
const AssetCategoriesPage = page(loadFixedAssets, 'AssetCategoriesPage');
const AssetTaxPage = page(loadFixedAssets, 'AssetTaxPage');
const SmallSuppliersPage = page(loadSmallSuppliers, 'SmallSuppliersPage');
const NoticesPage = page(loadNotices, 'NoticesPage');
const NoticePage = page(loadNotices, 'NoticePage');
const PracticeNoticesPage = page(loadPracticeNotices, 'PracticeNoticesPage');
const CashPlanPage = page(loadCashPlan, 'CashPlanPage');
const LoansLayout = page(loadLoans, 'LoansLayout');
const LoansPage = page(loadLoans, 'LoansPage');
const LoanPage = page(loadLoans, 'LoanPage');
const LoansDuePage = page(loadLoans, 'LoansDuePage');
const LoanInterestPage = page(loadLoans, 'LoanInterestPage');
const LeadsLayout = page(loadLeads, 'LeadsLayout');
const LeadBoardPage = page(loadLeads, 'LeadBoardPage');
const LeadsPage = page(loadLeads, 'LeadsPage');
const LeadPage = page(loadLeads, 'LeadPage');
const LeadFollowUpsPage = page(loadLeads, 'LeadFollowUpsPage');
const LeadReportPage = page(loadLeads, 'LeadReportPage');
const LeadStagesPage = page(loadLeads, 'LeadStagesPage');
const PayrollLayout = page(loadPayroll, 'PayrollLayout');
const PayRunsPage = page(loadPayroll, 'PayRunsPage');
const PayRunPage = page(loadPayroll, 'PayRunPage');
const PayslipPage = page(loadPayroll, 'PayslipPage');
const EmployeesPage = page(loadPayroll, 'EmployeesPage');
const EmployeePage = page(loadPayroll, 'EmployeePage');
const PayrollReportPage = page(loadPayroll, 'PayrollReportPage');
const PayrollSettingsPage = page(loadPayroll, 'PayrollSettingsPage');
const ProjectsLayout = page(loadProjects, 'ProjectsLayout');
const ProjectsPage = page(loadProjects, 'ProjectsPage');
const ProjectPage = page(loadProjects, 'ProjectPage');
const ProjectTimePage = page(loadProjects, 'ProjectTimePage');
const ProjectPeoplePage = page(loadProjects, 'ProjectPeoplePage');
const ProjectProfitPage = page(loadProjects, 'ProjectProfitPage');
const ProjectHoursPage = page(loadProjects, 'ProjectHoursPage');
const ProcurementLayout = page(loadProcurement, 'ProcurementLayout');
const RequisitionsPage = page(loadProcurement, 'RequisitionsPage');
const RequisitionPage = page(loadProcurement, 'RequisitionPage');
const OpenOrdersPage = page(loadProcurement, 'OpenOrdersPage');
const ReceiveOrderPage = page(loadProcurement, 'ReceiveOrderPage');
const GoodsReceiptsPage = page(loadProcurement, 'GoodsReceiptsPage');
const GoodsReceiptPage = page(loadProcurement, 'GoodsReceiptPage');
const BillCheckPage = page(loadProcurement, 'BillCheckPage');
const SupplierScoresPage = page(loadProcurement, 'SupplierScoresPage');
const ProcurementSettingsPage = page(loadProcurement, 'ProcurementSettingsPage');
const JobWorkLayout = page(loadJobWork, 'JobWorkLayout');
const JobOrdersPage = page(loadJobWork, 'JobOrdersPage');
const JobOrderPage = page(loadJobWork, 'JobOrderPage');
const JobOutPage = page(loadJobWork, 'JobOutPage');
const JobRegisterPage = page(loadJobWork, 'JobRegisterPage');
const JobChallanPage = page(loadJobWork, 'JobChallanPage');
const MarketYardLayout = page(loadMarketYard, 'MarketYardLayout');
const YardLotsPage = page(loadMarketYard, 'YardLotsPage');
const YardLotPage = page(loadMarketYard, 'YardLotPage');
const YardToBillPage = page(loadMarketYard, 'YardToBillPage');
const YardMakeBillPage = page(loadMarketYard, 'YardMakeBillPage');
const YardBillsPage = page(loadMarketYard, 'YardBillsPage');
const YardBillPage = page(loadMarketYard, 'YardBillPage');
const YardRegisterPage = page(loadMarketYard, 'YardRegisterPage');
const YardChargesPage = page(loadMarketYard, 'YardChargesPage');
const SharesLayout = page(loadShares, 'SharesLayout');
const ShareHoldingsPage = page(loadShares, 'ShareHoldingsPage');
const ShareTradesPage = page(loadShares, 'ShareTradesPage');
const ShareGainsPage = page(loadShares, 'ShareGainsPage');
const ScripsPage = page(loadShares, 'ScripsPage');
const TradingAccountsLayout = page(loadTradingAccounts, 'TradingAccountsLayout');
const TradingReportPage = page(loadTradingAccounts, 'TradingReportPage');
const TradingLinesPage = page(loadTradingAccounts, 'TradingLinesPage');
const TradingItemsPage = page(loadTradingAccounts, 'TradingItemsPage');
const TradingLedgersPage = page(loadTradingAccounts, 'TradingLedgersPage');
const ManufacturingLayout = page(loadManufacturing, 'ManufacturingLayout');
const WorkOrdersPage = page(loadManufacturing, 'WorkOrdersPage');
const WorkOrderPage = page(loadManufacturing, 'WorkOrderPage');
const RecipesPage = page(loadManufacturing, 'RecipesPage');
const RecipePage = page(loadManufacturing, 'RecipePage');
const ProductionReportPage = page(loadManufacturing, 'ProductionReportPage');
const PosLayout = page(loadPos, 'PosLayout');
const CounterPage = page(loadPos, 'CounterPage');
const PosSalesPage = page(loadPos, 'PosSalesPage');
const PosSalePage = page(loadPos, 'PosSalePage');
const ShiftsPage = page(loadPos, 'ShiftsPage');
const ShiftPage = page(loadPos, 'ShiftPage');
const PosReportPage = page(loadPos, 'PosReportPage');
const PosSettingsPage = page(loadPos, 'PosSettingsPage');
const FxLayout = page(loadFx, 'FxLayout');
const FxDocumentsPage = page(loadFx, 'FxDocumentsPage');
const FxDocumentFormPage = page(loadFx, 'FxDocumentFormPage');
const FxDocumentPage = page(loadFx, 'FxDocumentPage');
const FxOutstandingPage = page(loadFx, 'FxOutstandingPage');
const FxGainsPage = page(loadFx, 'FxGainsPage');
const FxExportsPage = page(loadFx, 'FxExportsPage');
const FxRatesPage = page(loadFx, 'FxRatesPage');
const ReportsCentrePage = page(loadReports, 'ReportsCentrePage');
const OutstandingLayout = page(loadReports, 'OutstandingLayout');
const OutstandingIndexRedirect = page(loadReports, 'OutstandingIndexRedirect');
const ReceivablesPage = page(loadReports, 'ReceivablesPage');
const PayablesPage = page(loadReports, 'PayablesPage');
const DueDatesPage = page(loadReports, 'DueDatesPage');
const FollowUpsPage = page(loadReports, 'FollowUpsPage');
const CashBookPage = page(loadReports, 'CashBookPage');
const BankBookPage = page(loadReports, 'BankBookPage');
const JournalRegisterPage = page(loadReports, 'JournalRegisterPage');
const SalesRegisterPage = page(loadReports, 'SalesRegisterPage');
const PartyStatementPage = page(loadReports, 'PartyStatementPage');
const SalesReturnsRegisterPage = page(loadReports, 'SalesReturnsRegisterPage');
const ItemWiseSalesPage = page(loadReports, 'ItemWiseSalesPage');
const CustomerSummaryPage = page(loadReports, 'CustomerSummaryPage');
const AgentSummaryPage = page(loadReports, 'AgentSummaryPage');
const AgentSalesPage = page(loadReports, 'AgentSalesPage');
const QuotationRegisterPage = page(loadReports, 'QuotationRegisterPage');
const PurchaseRegisterPage = page(loadReports, 'PurchaseRegisterPage');
const PurchaseReturnsRegisterPage = page(loadReports, 'PurchaseReturnsRegisterPage');
const ItemWisePurchasesPage = page(loadReports, 'ItemWisePurchasesPage');
const SupplierSummaryPage = page(loadReports, 'SupplierSummaryPage');
const ExpenseRegisterPage = page(loadReports, 'ExpenseRegisterPage');
const ExpenseCategorySummaryPage = page(loadReports, 'ExpenseCategorySummaryPage');
const StatementCategorySummaryPage = page(loadReports, 'StatementCategorySummaryPage');
const InterestChargesSummaryPage = page(loadReports, 'InterestChargesSummaryPage');
const ItrPackPage = page(loadReports, 'ItrPackPage');
const ProfitAndLossPage = page(loadReports, 'ProfitAndLossPage');
const BalanceSheetPage = page(loadReports, 'BalanceSheetPage');
const CaBalanceSheetPage = page(loadReports, 'CaBalanceSheetPage');
const FundFlowPage = page(loadReports, 'FundFlowPage');
const LateInterestPage = page(loadReports, 'LateInterestPage');
const RcmRegisterPage = page(loadReports, 'RcmRegisterPage');
const ItcRegisterPage = page(loadReports, 'ItcRegisterPage');
const GstPaymentRegisterPage = page(loadReports, 'GstPaymentRegisterPage');
const CashFlowPage = page(loadReports, 'CashFlowPage');
const AccountingLayout = page(loadAccounting, 'AccountingLayout');
const AccountingSettingsPage = page(loadAccounting, 'AccountingSettingsPage');
const BooksCheckPage = page(loadAccounting, 'BooksCheckPage');
const DayBookPage = page(loadAccounting, 'DayBookPage');
const AccountingLedgersPage = page(loadAccounting, 'LedgersPage');
const LedgerStatementPage = page(loadAccounting, 'LedgerStatementPage');
const TrialBalancePage = page(loadAccounting, 'TrialBalancePage');
const MemoEntryPage = page(loadAccounting, 'MemoEntryPage');
const MemoPage = page(loadAccounting, 'MemoPage');
const MemosPage = page(loadAccounting, 'MemosPage');
const VoucherEntryPage = page(loadAccounting, 'VoucherEntryPage');
const VoucherPage = page(loadAccounting, 'VoucherPage');
const VouchersPage = page(loadAccounting, 'VouchersPage');
const YearEndListPage = page(loadAccounting, 'YearEndListPage');
const YearEndPage = page(loadAccounting, 'YearEndPage');
const ApprovalsPage = page(loadApprovals, 'ApprovalsPage');
const ApprovalsItemPage = page(loadApprovalsItem, 'ApprovalsItemPage');
const GroupReportsPage = page(loadGroupReports, 'GroupReportsPage');
const GroupFormPage = page(loadGroupReports, 'GroupFormPage');
const GroupReportPage = page(loadGroupReports, 'GroupReportPage');
const AssistantPage = page(loadAssistant, 'AssistantPage');
const BudgetsLayout = page(loadBudgets, 'BudgetsLayout');
const BudgetsPage = page(loadBudgets, 'BudgetsPage');
const BudgetFormPage = page(loadBudgets, 'BudgetFormPage');
const BudgetReportPage = page(loadBudgets, 'BudgetReportPage');
const CostCentreSummaryPage = page(loadBudgets, 'CostCentreSummaryPage');
const BankingChequeLayoutPage = page(loadBankingChequeLayout, 'BankingChequeLayoutPage');
const BankingChequesPage = page(loadBankingCheques, 'BankingChequesPage');
const BankingContrasPage = page(loadBankingContras, 'BankingContrasPage');
const BankingDocumentPage = page(loadBankingDocument, 'BankingDocumentPage');
const BankingSmallBalancesPage = page(loadBankingSmallBalances, 'BankingSmallBalancesPage');
const BankingOnAccountPage = page(loadBankingOnAccount, 'BankingOnAccountPage');
const BankingPaymentsPage = page(loadBankingPayments, 'BankingPaymentsPage');
const BankingReceiptsPage = page(loadBankingReceipts, 'BankingReceiptsPage');
const BankingReconciliationPage = page(loadBankingReconciliation, 'BankingReconciliationPage');
const BankingReconciliationAccountPage = page(loadBankingReconciliationAccount, 'BankingReconciliationAccountPage');
const ExpensePage = page(loadExpense, 'ExpensePage');
const ExpenseReceiptsPage = page(loadExpenseReceipts, 'ExpenseReceiptsPage');
const ExpenseRecurringPage = page(loadExpenseRecurring, 'ExpenseRecurringPage');
const ExpenseRecurringListPage = page(loadExpenseRecurringList, 'ExpenseRecurringListPage');
const ExpensesPage = page(loadExpenses, 'ExpensesPage');
const NotificationsPage = page(loadNotifications, 'NotificationsPage');
const FeatureDirectoryPage = page(loadFeatureDirectory, 'FeatureDirectoryPage');
const AdjustmentPage = page(loadInventory, 'AdjustmentPage');
const AdjustmentsPage = page(loadInventory, 'AdjustmentsPage');
const BarcodesPage = page(loadInventory, 'BarcodesPage');
const BatchPage = page(loadInventory, 'BatchPage');
const BatchesPage = page(loadInventory, 'BatchesPage');
const GodownsPage = page(loadInventory, 'GodownsPage');
const InventoryLayout = page(loadInventory, 'InventoryLayout');
const ItemLedgerPage = page(loadInventory, 'ItemLedgerPage');
const StockSpeedPage = page(loadInventory, 'StockSpeedPage');
const LowStockPage = page(loadInventory, 'LowStockPage');
const PackingPage = page(loadInventory, 'PackingPage');
const StockCountPage = page(loadInventory, 'StockCountPage');
const StockCountsPage = page(loadInventory, 'StockCountsPage');
const StockPage = page(loadInventory, 'StockPage');
const StockValuationPage = page(loadInventory, 'StockValuationPage');
const TransferPage = page(loadInventory, 'TransferPage');
const TransfersPage = page(loadInventory, 'TransfersPage');
const BankAccountsPage = page(loadMasters, 'BankAccountsPage');
const CustomersPage = page(loadMasters, 'CustomersPage');
const CostCentresPage = page(loadMasters, 'CostCentresPage');
const ItemGroupsPage = page(loadMasters, 'ItemGroupsPage');
const ExpenseCategoriesPage = page(loadMasters, 'ExpenseCategoriesPage');
const HsnCodesPage = page(loadMasters, 'HsnCodesPage');
const ItemsPage = page(loadMasters, 'ItemsPage');
const LedgerGroupsPage = page(loadMasters, 'LedgerGroupsPage');
const LedgersPage = page(loadMasters, 'LedgersPage');
const MastersHubPage = page(loadMasters, 'MastersHubPage');
const MastersLayout = page(loadMasters, 'MastersLayout');
const SuppliersPage = page(loadMasters, 'SuppliersPage');
const TaxRatesPage = page(loadMasters, 'TaxRatesPage');
const PracticeClientsPage = page(loadPracticeClients, 'PracticeClientsPage');
const PracticeOverviewPage = page(loadPracticeOverview, 'PracticeOverviewPage');
const PracticeStatementsPage = page(loadPracticeStatements, 'PracticeStatementsPage');
const PracticeGstPage = page(loadPracticeGst, 'PracticeGstPage');
const PracticeFeesPage = page(loadPracticeFees, 'PracticeFeesPage');
const PracticeGstAnnualPage = page(loadPracticeGstAnnual, 'PracticeGstAnnualPage');
const PracticeReviewPage = page(loadPracticeReview, 'PracticeReviewPage');
const PracticeReviewItemPage = page(loadPracticeReviewItem, 'PracticeReviewItemPage');
const PracticeRequestsPage = page(loadPracticeRequests, 'PracticeRequestsPage');
const PracticeRequestPage = page(loadPracticeRequests, 'PracticeRequestPage');
const PracticeYearEndPage = page(loadPracticeYearEnd, 'PracticeYearEndPage');
const TasksLayout = page(loadPracticeTasks, 'TasksLayout');
const TasksPage = page(loadPracticeTasks, 'TasksPage');
const EveryClientPage = page(loadPracticeTasks, 'EveryClientPage');
const RepeatingWorkPage = page(loadPracticeTasks, 'RepeatingWorkPage');
const PracticeRolesPage = page(loadPracticeRoles, 'PracticeRolesPage');
const PracticeTeamPage = page(loadPracticeTeam, 'PracticeTeamPage');
const PracticeActivityPage = page(loadPracticeActivity, 'PracticeActivityPage');
const PurchaseBillPage = page(loadPurchaseBill, 'PurchaseBillPage');
const PurchaseBillsPage = page(loadPurchaseBills, 'PurchaseBillsPage');
const PurchaseDebitNotePage = page(loadPurchaseDebitNote, 'PurchaseDebitNotePage');
const PurchaseDebitNotesPage = page(loadPurchaseDebitNotes, 'PurchaseDebitNotesPage');
const PurchaseOrderPage = page(loadPurchaseOrder, 'PurchaseOrderPage');
const PurchaseOrdersPage = page(loadPurchaseOrders, 'PurchaseOrdersPage');
const SalesCreditNotePage = page(loadSalesCreditNote, 'SalesCreditNotePage');
const SalesClientFeesPage = page(loadSalesClientFees, 'SalesClientFeesPage');
const SalesCreditNotesPage = page(loadSalesCreditNotes, 'SalesCreditNotesPage');
const SalesChallanPage = page(loadSalesDocuments, 'SalesChallanPage');
const SalesChallansPage = page(loadSalesDocuments, 'SalesChallansPage');
const SalesProformaPage = page(loadSalesDocuments, 'SalesProformaPage');
const SalesProformasPage = page(loadSalesDocuments, 'SalesProformasPage');
const SalesOrderPage = page(loadSalesDocuments, 'SalesOrderPage');
const SalesOrdersPage = page(loadSalesDocuments, 'SalesOrdersPage');
const SalesQuotationPage = page(loadSalesDocuments, 'SalesQuotationPage');
const SalesQuotationsPage = page(loadSalesDocuments, 'SalesQuotationsPage');
const SalesAgentsPage = page(loadSalesAgents, 'SalesAgentsPage');
const SalesPackingListPage = page(loadSalesPackingList, 'SalesPackingListPage');
const SalesInvoicePage = page(loadSalesInvoice, 'SalesInvoicePage');
const SalesInvoicesPage = page(loadSalesInvoices, 'SalesInvoicesPage');
const SalesRecurringListPage = page(loadSalesRecurring, 'SalesRecurringListPage');
const SalesRecurringPage = page(loadSalesRecurring, 'SalesRecurringPage');
const SettingsApprovalRulesPage = page(loadSettings, 'SettingsApprovalRulesPage');
const SettingsDocumentsPage = page(loadSettings, 'SettingsDocumentsPage');
const SettingsEntryRulesPage = page(loadSettings, 'SettingsEntryRulesPage');
const SettingsFeaturesPage = page(loadSettings, 'SettingsFeaturesPage');
const SettingsInventoryPage = page(loadSettings, 'SettingsInventoryPage');
const SettingsLanguagePage = page(loadSettings, 'SettingsLanguagePage');
const SettingsLayout = page(loadSettings, 'SettingsLayout');
const SettingsNumberingPage = page(loadSettings, 'SettingsNumberingPage');
const SettingsPrintPage = page(loadSettings, 'SettingsPrintPage');
const SettingsReviewPage = page(loadSettings, 'SettingsReviewPage');
const SettingsAccessPage = page(loadSettingsAccess, 'SettingsAccessPage');
const SettingsBillingPage = page(loadSettingsBilling, 'SettingsBillingPage');
const SettingsReferPage = page(loadSettingsRefer, 'SettingsReferPage');
const SettingsAuditPage = page(loadSettingsAudit, 'SettingsAuditPage');
const TdsOverviewPage = page(loadTds, 'TdsOverviewPage');
const TdsHeldBackPage = page(loadTds, 'TdsHeldBackPage');
const TdsPartiesPage = page(loadTds, 'TdsPartiesPage');
const TdsSettingsPage = page(loadTds, 'TdsSettingsPage');
const BookImportPage = page(loadBookImports, 'BookImportPage');
const BookImportsPage = page(loadBookImports, 'BookImportsPage');
const BooksExportPage = page(loadBooksExport, 'BooksExportPage');
const GstCentrePage = page(loadGst, 'GstCentrePage');
const GstSettingsPage = page(loadGst, 'GstSettingsPage');
const Gstr1Page = page(loadGstGstr1, 'Gstr1Page');
const Gstr2bPage = page(loadGstGstr2b, 'Gstr2bPage');
const Gstr3bPage = page(loadGstGstr3b, 'Gstr3bPage');
const EinvoicesPage = page(loadEinvoices, 'EinvoicesPage');
const EwayBillsPage = page(loadEwayBills, 'EwayBillsPage');
const GstAdvancesPage = page(loadGstAdvances, 'GstAdvancesPage');
const HsnSummaryPage = page(loadGstHsnSummary, 'HsnSummaryPage');
const SettingsCompanyPage = page(loadSettingsCompany, 'SettingsCompanyPage');
const SettingsRolesPage = page(loadSettingsRoles, 'SettingsRolesPage');
const SettingsUsersPage = page(loadSettingsUsers, 'SettingsUsersPage');
const BankRulesPage = page(loadStatement, 'BankRulesPage');
const PartiesPage = page(loadStatement, 'PartiesPage');
const PartyDetailPage = page(loadStatement, 'PartyDetailPage');
const StatementLayout = page(loadStatement, 'StatementLayout');
const TransactionsPage = page(loadStatement, 'TransactionsPage');
const UploadsPage = page(loadStatement, 'UploadsPage');
const SubmissionsPage = page(loadSubmissions, 'SubmissionsPage');
const PapersPage = page(loadPapers, 'PapersPage');
const MonthsPage = page(loadPapers, 'MonthsPage');
const SignOffsPage = page(loadSignOffs, 'SignOffsPage');
const SignOffPage = page(loadSignOffs, 'SignOffPage');
const PracticeSignOffsPage = page(loadSignOffs, 'PracticeSignOffsPage');
const PracticeSignOffPage = page(loadSignOffs, 'PracticeSignOffPage');
const PracticeMonthsPage = page(loadPracticePapers, 'PracticeMonthsPage');
const PracticeCustomerMonthsPage = page(loadPracticePapers, 'PracticeCustomerMonthsPage');
const PracticePapersLayout = page(loadPracticePapers, 'PracticePapersLayout');
const PracticeInboxPage = page(loadPracticePapers, 'PracticeInboxPage');
const PracticeCustomersPage = page(loadPracticePapers, 'PracticeCustomersPage');
const FilesPage = page(loadFiles, 'FilesPage');
const RequestsPage = page(loadRequests, 'RequestsPage');
const RequestPage = page(loadRequests, 'RequestPage');
const BankingLayout = page(loadBankingLayout, 'BankingLayout');
const ExpensesLayout = page(loadExpensesLayout, 'ExpensesLayout');
const PurchaseLayout = page(loadPurchaseLayout, 'PurchaseLayout');
const SalesLayout = page(loadSalesLayout, 'SalesLayout');

/**
 * `/login` is public, outside the app shell. Everything else is nested under
 * the app-shell layout route and gated by `RequireAuth` — see RequireAuth.tsx.
 *
 * Every route below Dashboard is wrapped in `RequirePermission` with the same
 * D8 key its `NAV_ITEMS` entry uses (`widgets/app-shell/navItems.ts`), so a
 * deep link to a module the session can't see renders the no-access state
 * instead of the page (T-0311 WP-D, AC #10). Dashboard itself is never
 * wrapped — it is the one item `NAV_ITEMS` always shows.
 *
 * `/masters` nests `MastersLayout` and its resource routes under the same
 * `RequirePermission permission="masters.view"` wrapper (see that wrapper's
 * doc comment). WP-E1 wired Customers/Suppliers/Ledger Groups/Ledgers;
 * WP-E2 wired Items/Bank Accounts/Tax Rates/HSN-SAC/Expense Categories as
 * more children of the same route (plus `MastersLayout`'s tab list).
 *
 * There is no `/ca-workspace` route: D8 leaves CA Workspace out of `NAV_ITEMS`
 * entirely (no permission key exists for it yet), and fail-closed applies to
 * the route too — there is nothing to gate it with, so it isn't routed.
 *
 * Only `/` (Dashboard) has a real page; the rest of HANDOFF §4.3's page list
 * routes to `ComingSoonPage` until its own ticket lands.
 */
/**
 * The developer kit page (T-4004 D12). In `vite build` the mode is `production`, so this condition
 * is a constant `false` and the branch and its dynamic import are removed: no route and no chunk
 * ship. `MODE` is checked as well as `DEV` because the repo-root `.env` sets `NODE_ENV=development`,
 * which makes `import.meta.env.DEV` true even in a build.
 */
const DesignShowcasePage = import.meta.env.DEV && import.meta.env.MODE !== 'production'
  ? lazy(() => import('../../pages/dev-design/index.js').then((module) => ({ default: module.DesignShowcasePage })))
  : null;

const SharedInvoicePage = page(loadSharedInvoice, 'SharedInvoicePage');

const router = createBrowserRouter([
  {
    path: '/login',
    element: <LoginPage />,
  },
  {
    path: '/forgot-password',
    element: <ForgotPasswordPage />,
  },
  {
    path: '/reset-password',
    element: <ResetPasswordPage />,
  },
  {
    path: '/accept-invite',
    element: <AcceptInvitePage />,
  },
  {
    path: '/shared/invoice',
    element: (
      <Suspense fallback={null}>
        <SharedInvoicePage />
      </Suspense>
    ),
  },
  {
    path: '/',
    element: (
      <RequireAuth>
        <AppShell />
      </RequireAuth>
    ),
    children: companyPages([
      { index: true, element: <DashboardPage /> },
      ...(DesignShowcasePage ? [{ path: '__design', element: <DesignShowcasePage /> }] : []),
      {
        path: 'sales',
        element: (
          <RequirePermission permission="sales.view">
            <RequireMode mode="company">
              <Outlet />
            </RequireMode>
          </RequirePermission>
        ),
        children: [
          { index: true, element: <Navigate to="/sales/invoices" replace /> },
          {
            element: <SalesLayout />,
            children: [
              { path: 'invoices', element: <SalesInvoicesPage /> },
              { path: 'quotations', element: <SalesQuotationsPage /> },
              { path: 'proformas', element: <SalesProformasPage /> },
              { path: 'orders', element: <SalesOrdersPage /> },
              { path: 'challans', element: <SalesChallansPage /> },
              { path: 'credit-notes', element: <SalesCreditNotesPage /> },
              { path: 'recurring', element: <SalesRecurringListPage /> },
              { path: 'agents', element: <SalesAgentsPage /> },
              { path: 'client-fees', element: <SalesClientFeesPage /> },
            ],
          },
          {
            path: 'invoices/new',
            element: (
              <RequirePermission permission="sales.create">
                <SalesInvoicePage />
              </RequirePermission>
            ),
          },
          { path: 'invoices/:id', element: <SalesInvoicePage /> },
          {
            path: 'quotations/new',
            element: (
              <RequirePermission permission="sales.create">
                <SalesQuotationPage />
              </RequirePermission>
            ),
          },
          { path: 'quotations/:id', element: <SalesQuotationPage /> },
          {
            path: 'proformas/new',
            element: (
              <RequirePermission permission="sales.create">
                <SalesProformaPage />
              </RequirePermission>
            ),
          },
          { path: 'proformas/:id', element: <SalesProformaPage /> },
          { path: 'documents/:id/packing-list', element: <SalesPackingListPage /> },
          {
            path: 'orders/new',
            element: (
              <RequirePermission permission="sales.create">
                <SalesOrderPage />
              </RequirePermission>
            ),
          },
          { path: 'orders/:id', element: <SalesOrderPage /> },
          {
            path: 'challans/new',
            element: (
              <RequirePermission permission="sales.create">
                <SalesChallanPage />
              </RequirePermission>
            ),
          },
          { path: 'challans/:id', element: <SalesChallanPage /> },
          { path: 'credit-notes/:id', element: <SalesCreditNotePage /> },
          {
            path: 'recurring/new',
            element: (
              <RequirePermission permission="sales.create">
                <SalesRecurringPage />
              </RequirePermission>
            ),
          },
          { path: 'recurring/:id', element: <SalesRecurringPage /> },
        ],
      },
      {
        path: 'purchase',
        element: (
          <RequirePermission permission="purchase.view">
            <Outlet />
          </RequirePermission>
        ),
        children: [
          { index: true, element: <Navigate to="/purchase/bills" replace /> },
          {
            element: <PurchaseLayout />,
            children: [
              { path: 'bills', element: <PurchaseBillsPage /> },
              { path: 'orders', element: <PurchaseOrdersPage /> },
              { path: 'debit-notes', element: <PurchaseDebitNotesPage /> },
              { path: 'small-suppliers', element: <SmallSuppliersPage /> },
            ],
          },
          {
            path: 'bills/new',
            element: (
              <RequirePermission permission="purchase.create">
                <PurchaseBillPage />
              </RequirePermission>
            ),
          },
          { path: 'bills/:id', element: <PurchaseBillPage /> },
          {
            path: 'orders/new',
            element: (
              <RequirePermission permission="purchase.create">
                <PurchaseOrderPage />
              </RequirePermission>
            ),
          },
          { path: 'orders/:id', element: <PurchaseOrderPage /> },
          { path: 'debit-notes/:id', element: <PurchaseDebitNotePage /> },
        ],
      },
      {
        path: 'expenses',
        element: (
          <RequirePermission permission="expenses.view">
            <Outlet />
          </RequirePermission>
        ),
        children: [
          { index: true, element: <Navigate to="/expenses/list" replace /> },
          {
            element: <ExpensesLayout />,
            children: [
              { path: 'list', element: <ExpensesPage /> },
              { path: 'receipts', element: <ExpenseReceiptsPage /> },
              { path: 'recurring', element: <ExpenseRecurringListPage /> },
            ],
          },
          {
            path: 'new',
            element: (
              <RequirePermission permission="expenses.create">
                <ExpensePage />
              </RequirePermission>
            ),
          },
          {
            path: 'recurring/new',
            element: (
              <RequirePermission permission="expenses.create">
                <ExpenseRecurringPage />
              </RequirePermission>
            ),
          },
          { path: 'recurring/:id', element: <ExpenseRecurringPage /> },
          { path: ':id', element: <ExpensePage /> },
        ],
      },
      {
        path: 'banking',
        element: (
          <RequirePermission permission="banking.view">
            <Outlet />
          </RequirePermission>
        ),
        children: [
          { index: true, element: <Navigate to="/banking/receipts" replace /> },
          {
            element: <BankingLayout />,
            children: [
              { path: 'receipts', element: <BankingReceiptsPage /> },
              { path: 'payments', element: <BankingPaymentsPage /> },
              { path: 'on-account', element: <BankingOnAccountPage /> },
              { path: 'cash-plan', element: <CashPlanPage /> },
              { path: 'small-balances', element: <BankingSmallBalancesPage /> },
              { path: 'contras', element: <BankingContrasPage /> },
              { path: 'cheques', element: <BankingChequesPage /> },
              { path: 'cheque-layout', element: <BankingChequeLayoutPage /> },
              { path: 'reconciliation', element: <BankingReconciliationPage /> },
              { path: 'reconciliation/:bankAccountId', element: <BankingReconciliationAccountPage /> },
            ],
          },
          {
            path: 'receipts/new',
            element: (
              <RequirePermission permission="banking.create">
                <BankingDocumentPage kind="receipts" />
              </RequirePermission>
            ),
          },
          { path: 'receipts/:id', element: <BankingDocumentPage kind="receipts" /> },
          {
            path: 'payments/new',
            element: (
              <RequirePermission permission="banking.create">
                <BankingDocumentPage kind="payments" />
              </RequirePermission>
            ),
          },
          { path: 'payments/:id', element: <BankingDocumentPage kind="payments" /> },
          {
            path: 'contras/new',
            element: (
              <RequirePermission permission="banking.create">
                <BankingDocumentPage kind="contras" />
              </RequirePermission>
            ),
          },
          { path: 'contras/:id', element: <BankingDocumentPage kind="contras" /> },
        ],
      },
      {
        path: 'statement',
        element: (
          <RequirePermission permission="statement.view">
            <StatementLayout />
          </RequirePermission>
        ),
        children: [
          { index: true, element: <Navigate to="/statement/transactions" replace /> },
          { path: 'transactions', element: <TransactionsPage /> },
          { path: 'parties', element: <PartiesPage /> },
          { path: 'parties/:id', element: <PartyDetailPage /> },
          { path: 'rules', element: <BankRulesPage /> },
          { path: 'uploads', element: <UploadsPage /> },
        ],
      },
      {
        path: 'accounting',
        element: (
          <RequirePermission permission="accounting.view">
            <RequireMode mode="company">
              <Outlet />
            </RequireMode>
          </RequirePermission>
        ),
        children: [
          { index: true, element: <Navigate to="/accounting/vouchers" replace /> },
          {
            element: <AccountingLayout />,
            children: [
              { path: 'vouchers', element: <VouchersPage /> },
              {
                path: 'day-book',
                element: (
                  <RequirePermission permission="reports.view">
                    <DayBookPage />
                  </RequirePermission>
                ),
              },
              {
                path: 'ledgers',
                element: (
                  <RequirePermission permission="reports.view" allOf={PROFIT_FIGURE_KEYS}>
                    <Outlet />
                  </RequirePermission>
                ),
                children: [
                  { index: true, element: <AccountingLedgersPage /> },
                  { path: ':ledgerId', element: <LedgerStatementPage /> },
                ],
              },
              {
                path: 'trial-balance',
                element: (
                  <RequirePermission permission="reports.view" allOf={PROFIT_FIGURE_KEYS}>
                    <TrialBalancePage />
                  </RequirePermission>
                ),
              },
              {
                path: 'books-check',
                element: (
                  <RequirePermission permission="reports.view">
                    <BooksCheckPage />
                  </RequirePermission>
                ),
              },
              { path: 'memos', element: <MemosPage /> },
              { path: 'year-end', element: <YearEndListPage /> },
              { path: 'year-end/:fyId', element: <YearEndPage /> },
              { path: 'settings', element: <AccountingSettingsPage /> },
            ],
          },
          {
            path: 'memos/new',
            element: (
              <RequirePermission permission="accounting.create">
                <MemoEntryPage />
              </RequirePermission>
            ),
          },
          { path: 'memos/:id', element: <MemoPage /> },
          {
            path: 'memos/:id/edit',
            element: (
              <RequirePermission permission="accounting.edit">
                <MemoEntryPage />
              </RequirePermission>
            ),
          },
          {
            path: 'vouchers/new',
            element: (
              <RequirePermission permission="accounting.create">
                <VoucherEntryPage />
              </RequirePermission>
            ),
          },
          { path: 'vouchers/:id', element: <VoucherPage /> },
          {
            path: 'vouchers/:id/edit',
            element: (
              <RequirePermission permission="accounting.edit">
                <VoucherEntryPage />
              </RequirePermission>
            ),
          },
        ],
      },
      {
        path: 'masters',
        element: (
          <RequirePermission permission="masters.view">
            <MastersLayout />
          </RequirePermission>
        ),
        children: [
          { index: true, element: <MastersHubPage /> },
          { path: 'customers', element: <CustomersPage /> },
          { path: 'suppliers', element: <SuppliersPage /> },
          { path: 'ledger-groups', element: <LedgerGroupsPage /> },
          { path: 'ledgers', element: <LedgersPage /> },
          { path: 'items', element: <ItemsPage /> },
          { path: 'bank-accounts', element: <BankAccountsPage /> },
          { path: 'tax-rates', element: <TaxRatesPage /> },
          { path: 'hsn-codes', element: <HsnCodesPage /> },
          { path: 'expense-categories', element: <ExpenseCategoriesPage /> },
          { path: 'cost-centres', element: <CostCentresPage /> },
          { path: 'item-groups', element: <ItemGroupsPage /> },
        ],
      },
      {
        path: 'group-reports',
        element: (
          <RequirePermission permission="reports.view" allOf={PROFIT_FIGURE_KEYS}>
            <RequireMode mode="company">
              <Outlet />
            </RequireMode>
          </RequirePermission>
        ),
        children: [
          { index: true, element: <GroupReportsPage /> },
          { path: 'new', element: <GroupFormPage /> },
          { path: ':id', element: <GroupReportPage /> },
          { path: ':id/edit', element: <GroupFormPage /> },
        ],
      },
      {
        path: 'budgets',
        element: (
          <RequirePermission permission="budgets.view">
            <RequireMode mode="company">
              <Outlet />
            </RequireMode>
          </RequirePermission>
        ),
        children: [
          {
            element: <BudgetsLayout />,
            children: [
              { index: true, element: <BudgetsPage /> },
              { path: 'cost-centres', element: <CostCentreSummaryPage /> },
            ],
          },
          {
            path: 'new',
            element: (
              <RequirePermission permission="budgets.create">
                <BudgetFormPage />
              </RequirePermission>
            ),
          },
          { path: ':id', element: <BudgetReportPage /> },
          {
            path: ':id/edit',
            element: (
              <RequirePermission permission="budgets.edit">
                <BudgetFormPage />
              </RequirePermission>
            ),
          },
        ],
      },
      {
        path: 'submissions',
        element: (
          <RequireMode mode="company">
            <RequireAnyPermission permissions={SUBMISSION_PERMISSIONS}>
              <SubmissionsPage />
            </RequireAnyPermission>
          </RequireMode>
        ),
      },
      {
        path: 'requests',
        element: (
          <RequireMode mode="company">
            <RequirePermission permission="tasks.view">
              <Outlet />
            </RequirePermission>
          </RequireMode>
        ),
        children: [
          { index: true, element: <RequestsPage /> },
          { path: ':id', element: <RequestPage /> },
        ],
      },
      {
        path: 'papers',
        element: (
          <RequireMode mode="company">
            <RequirePermission permission="portal.view">
              <Outlet />
            </RequirePermission>
          </RequireMode>
        ),
        children: [
          { index: true, element: <PapersPage /> },
          { path: 'months', element: <MonthsPage /> },
        ],
      },
      {
        path: 'sign-offs',
        element: (
          <RequireMode mode="company">
            <RequirePermission permission="portal.edit">
              <Outlet />
            </RequirePermission>
          </RequireMode>
        ),
        children: [
          { index: true, element: <SignOffsPage /> },
          { path: ':id', element: <SignOffPage /> },
        ],
      },
      {
        path: 'files',
        element: (
          <RequireMode mode="company">
            <RequirePermission permission="accounting.view">
              <FilesPage />
            </RequirePermission>
          </RequireMode>
        ),
      },
      {
        path: 'approvals',
        element: (
          <RequireMode mode="company">
            <RequireAnyPermission permissions={APPROVAL_PERMISSIONS}>
              <Outlet />
            </RequireAnyPermission>
          </RequireMode>
        ),
        children: [
          { index: true, element: <ApprovalsPage /> },
          { path: ':itemId', element: <ApprovalsItemPage /> },
        ],
      },
      {
        path: 'outstanding',
        element: (
          <RequirePermission permission="reports.view">
            <RequireMode mode="company">
              <Outlet />
            </RequireMode>
          </RequirePermission>
        ),
        children: [
          { index: true, element: <OutstandingIndexRedirect /> },
          {
            element: <OutstandingLayout />,
            children: [
              { path: 'receivables', element: <ReceivablesPage /> },
              { path: 'payables', element: <PayablesPage /> },
              { path: 'due-dates', element: <DueDatesPage /> },
              { path: 'follow-ups', element: <FollowUpsPage /> },
            ],
          },
        ],
      },
      {
        path: 'reports',
        element: (
          <RequirePermission permission="reports.view">
            <ReportsCentrePage />
          </RequirePermission>
        ),
      },
      {
        path: 'reports/cash-book',
        element: (
          <RequirePermission permission="reports.view">
            <CashBookPage />
          </RequirePermission>
        ),
      },
      {
        path: 'reports/bank-book',
        element: (
          <RequirePermission permission="reports.view">
            <BankBookPage />
          </RequirePermission>
        ),
      },
      {
        path: 'reports/journal-register',
        element: (
          <RequirePermission permission="reports.view">
            <JournalRegisterPage />
          </RequirePermission>
        ),
      },
      {
        path: 'reports/profit-and-loss',
        element: (
          <RequirePermission permission="reports.view" allOf={PROFIT_FIGURE_KEYS}>
            <ProfitAndLossPage />
          </RequirePermission>
        ),
      },
      {
        path: 'reports/balance-sheet',
        element: (
          <RequirePermission permission="reports.view" allOf={PROFIT_FIGURE_KEYS}>
            <BalanceSheetPage />
          </RequirePermission>
        ),
      },
      {
        path: 'reports/balance-sheet-ca',
        element: (
          <RequirePermission permission="reports.view" allOf={PROFIT_FIGURE_KEYS}>
            <CaBalanceSheetPage />
          </RequirePermission>
        ),
      },
      {
        path: 'reports/cash-flow',
        element: (
          <RequirePermission permission="reports.view" allOf={PROFIT_FIGURE_KEYS}>
            <CashFlowPage />
          </RequirePermission>
        ),
      },
      {
        path: 'reports/fund-flow',
        element: (
          <RequirePermission permission="reports.view" allOf={PROFIT_FIGURE_KEYS}>
            <FundFlowPage />
          </RequirePermission>
        ),
      },
      {
        path: 'reports/late-payment-interest',
        element: (
          <RequirePermission permission="reports.view">
            <LateInterestPage />
          </RequirePermission>
        ),
      },
      {
        path: 'reports/rcm-register',
        element: (
          <RequirePermission permission="reports.view" allOf={['purchase.view']}>
            <RcmRegisterPage />
          </RequirePermission>
        ),
      },
      {
        path: 'reports/itc-register',
        element: (
          <RequirePermission permission="reports.view" allOf={['purchase.view']}>
            <ItcRegisterPage />
          </RequirePermission>
        ),
      },
      {
        path: 'reports/gst-payment-register',
        element: (
          <RequirePermission permission="reports.view" allOf={['accounting.view']}>
            <GstPaymentRegisterPage />
          </RequirePermission>
        ),
      },
      {
        path: 'reports/party-statement',
        element: (
          <RequirePermission permission="reports.view" allOf={PROFIT_FIGURE_KEYS}>
            <PartyStatementPage />
          </RequirePermission>
        ),
      },
      {
        path: 'reports/sales-register',
        element: (
          <RequirePermission permission="reports.view">
            <SalesRegisterPage />
          </RequirePermission>
        ),
      },
      {
        path: 'reports/sales-returns',
        element: (
          <RequirePermission permission="reports.view">
            <SalesReturnsRegisterPage />
          </RequirePermission>
        ),
      },
      {
        path: 'reports/item-wise-sales',
        element: (
          <RequirePermission permission="reports.view">
            <ItemWiseSalesPage />
          </RequirePermission>
        ),
      },
      {
        path: 'reports/customer-summary',
        element: (
          <RequirePermission permission="reports.view">
            <CustomerSummaryPage />
          </RequirePermission>
        ),
      },
      {
        path: 'reports/agent-summary',
        element: (
          <RequirePermission permission="reports.view">
            <AgentSummaryPage />
          </RequirePermission>
        ),
      },
      {
        path: 'reports/agent-sales',
        element: (
          <RequirePermission permission="reports.view">
            <AgentSalesPage />
          </RequirePermission>
        ),
      },
      {
        path: 'reports/quotation-register',
        element: (
          <RequirePermission permission="reports.view">
            <QuotationRegisterPage />
          </RequirePermission>
        ),
      },
      {
        path: 'reports/purchase-register',
        element: (
          <RequirePermission permission="reports.view">
            <PurchaseRegisterPage />
          </RequirePermission>
        ),
      },
      {
        path: 'reports/purchase-returns',
        element: (
          <RequirePermission permission="reports.view">
            <PurchaseReturnsRegisterPage />
          </RequirePermission>
        ),
      },
      {
        path: 'reports/item-wise-purchases',
        element: (
          <RequirePermission permission="reports.view">
            <ItemWisePurchasesPage />
          </RequirePermission>
        ),
      },
      {
        path: 'reports/supplier-summary',
        element: (
          <RequirePermission permission="reports.view">
            <SupplierSummaryPage />
          </RequirePermission>
        ),
      },
      {
        path: 'reports/expense-register',
        element: (
          <RequirePermission permission="reports.view">
            <ExpenseRegisterPage />
          </RequirePermission>
        ),
      },
      {
        path: 'reports/expense-category-summary',
        element: (
          <RequirePermission permission="reports.view">
            <ExpenseCategorySummaryPage />
          </RequirePermission>
        ),
      },
      {
        path: 'reports/statement-category-summary',
        element: (
          <RequirePermission permission="reports.view" allOf={['statement.view']}>
            <StatementCategorySummaryPage />
          </RequirePermission>
        ),
      },
      {
        path: 'reports/interest-charges-summary',
        element: (
          <RequirePermission permission="reports.view" allOf={PROFIT_FIGURE_KEYS}>
            <InterestChargesSummaryPage />
          </RequirePermission>
        ),
      },
      {
        path: 'reports/itr-pack',
        element: (
          <RequirePermission permission="reports.export" allOf={PROFIT_FIGURE_KEYS}>
            <ItrPackPage />
          </RequirePermission>
        ),
      },
      {
        path: 'gst',
        element: (
          <RequirePermission permission="gst.view">
            <GstCentrePage />
          </RequirePermission>
        ),
      },
      {
        path: 'tds',
        element: (
          <RequirePermission permission="tds.view">
            <TdsOverviewPage />
          </RequirePermission>
        ),
      },
      {
        path: 'tds/held-back',
        element: (
          <RequirePermission permission="tds.view">
            <TdsHeldBackPage />
          </RequirePermission>
        ),
      },
      {
        path: 'tds/parties',
        element: (
          <RequirePermission permission="tds.view">
            <TdsPartiesPage />
          </RequirePermission>
        ),
      },
      {
        path: 'tds/settings',
        element: (
          <RequirePermission permission="tds.view">
            <TdsSettingsPage />
          </RequirePermission>
        ),
      },
      {
        path: 'gst',
        element: (
          <RequirePermission permission="gst.view">
            <GstCentrePage />
          </RequirePermission>
        ),
      },
      {
        path: 'import-books',
        element: (
          <RequirePermission permission="imports.view">
            <RequireMode mode="company">
              <Outlet />
            </RequireMode>
          </RequirePermission>
        ),
        children: [
          { index: true, element: <BookImportsPage purpose="books" /> },
          { path: ':id', element: <BookImportPage purpose="books" /> },
        ],
      },
      {
        path: 'import-documents',
        element: (
          <RequirePermission permission="imports.view">
            <RequireMode mode="company">
              <Outlet />
            </RequireMode>
          </RequirePermission>
        ),
        children: [
          { index: true, element: <BookImportsPage purpose="documents" /> },
          { path: ':id', element: <BookImportPage purpose="documents" /> },
        ],
      },
      {
        path: 'online-sales',
        element: (
          <RequirePermission permission="imports.view">
            <RequireMode mode="company">
              <Outlet />
            </RequireMode>
          </RequirePermission>
        ),
        children: [
          { index: true, element: <BookImportsPage purpose="shops" /> },
          { path: ':id', element: <BookImportPage purpose="shops" /> },
        ],
      },
      {
        path: 'export-books',
        element: (
          <RequirePermission permission="exports.export">
            <RequireMode mode="company">
              <BooksExportPage />
            </RequireMode>
          </RequirePermission>
        ),
      },
      {
        path: 'gst',
        element: (
          <RequirePermission permission="gst.view">
            <GstCentrePage />
          </RequirePermission>
        ),
      },
      {
        path: 'gst/gstr1',
        element: (
          <RequirePermission permission="gst.view">
            <Gstr1Page />
          </RequirePermission>
        ),
      },
      {
        path: 'gst/gstr3b',
        element: (
          <RequirePermission permission="gst.view">
            <Gstr3bPage />
          </RequirePermission>
        ),
      },
      {
        path: 'gst/gstr2b',
        element: (
          <RequirePermission permission="gst.view">
            <Gstr2bPage />
          </RequirePermission>
        ),
      },
      {
        path: 'gst/einvoices',
        element: (
          <RequirePermission permission="einvoice.view">
            <EinvoicesPage />
          </RequirePermission>
        ),
      },
      {
        path: 'gst/eway-bills',
        element: (
          <RequirePermission permission="ewaybill.view">
            <EwayBillsPage />
          </RequirePermission>
        ),
      },
      {
        path: 'gst/advances',
        element: (
          <RequirePermission permission="gst.view">
            <GstAdvancesPage />
          </RequirePermission>
        ),
      },
      {
        path: 'gst/hsn-summary',
        element: (
          <RequirePermission permission="gst.view">
            <HsnSummaryPage />
          </RequirePermission>
        ),
      },
      {
        path: 'gst/settings',
        element: (
          <RequirePermission permission="gst.view">
            <GstSettingsPage />
          </RequirePermission>
        ),
      },
      {
        path: 'fixed-assets',
        element: (
          <RequirePermission permission="fixedassets.view">
            <FixedAssetsLayout />
          </RequirePermission>
        ),
        children: [
          { index: true, element: <Navigate to="/fixed-assets/register" replace /> },
          { path: 'register', element: <AssetsPage /> },
          { path: 'register/:id', element: <AssetPage /> },
          { path: 'depreciation', element: <DepreciationPage /> },
          { path: 'categories', element: <AssetCategoriesPage /> },
          { path: 'income-tax', element: <AssetTaxPage /> },
        ],
      },
      {
        path: 'notices',
        element: (
          <RequirePermission permission="gst.view">
            <NoticesPage />
          </RequirePermission>
        ),
      },
      {
        path: 'notices/:id',
        element: (
          <RequirePermission permission="gst.view">
            <NoticePage />
          </RequirePermission>
        ),
      },
      {
        path: 'loans',
        element: (
          <RequirePermission permission="loans.view">
            <LoansLayout />
          </RequirePermission>
        ),
        children: [
          { index: true, element: <Navigate to="/loans/list" replace /> },
          { path: 'list', element: <LoansPage /> },
          { path: 'list/:id', element: <LoanPage /> },
          { path: 'due', element: <LoansDuePage /> },
          { path: 'interest', element: <LoanInterestPage /> },
        ],
      },
      {
        path: 'leads',
        element: (
          <RequirePermission permission="crm.view">
            <LeadsLayout />
          </RequirePermission>
        ),
        children: [
          { index: true, element: <Navigate to="/leads/board" replace /> },
          { path: 'board', element: <LeadBoardPage /> },
          { path: 'list', element: <LeadsPage /> },
          { path: 'list/:id', element: <LeadPage /> },
          { path: 'follow-ups', element: <LeadFollowUpsPage /> },
          { path: 'report', element: <LeadReportPage /> },
          { path: 'stages', element: <LeadStagesPage /> },
        ],
      },
      {
        path: 'payroll',
        element: (
          <RequirePermission permission="payroll.view">
            <PayrollLayout />
          </RequirePermission>
        ),
        children: [
          { index: true, element: <Navigate to="/payroll/runs" replace /> },
          { path: 'runs', element: <PayRunsPage /> },
          { path: 'runs/:id', element: <PayRunPage /> },
          { path: 'slips/:id', element: <PayslipPage /> },
          { path: 'employees', element: <EmployeesPage /> },
          { path: 'employees/:id', element: <EmployeePage /> },
          { path: 'report', element: <PayrollReportPage /> },
          { path: 'settings', element: <PayrollSettingsPage /> },
        ],
      },
      {
        path: 'projects',
        element: (
          <RequirePermission permission="projects.view">
            <ProjectsLayout />
          </RequirePermission>
        ),
        children: [
          { index: true, element: <Navigate to="/projects/list" replace /> },
          { path: 'list', element: <ProjectsPage /> },
          { path: 'list/:id', element: <ProjectPage /> },
          { path: 'time', element: <ProjectTimePage /> },
          { path: 'people', element: <ProjectPeoplePage /> },
          { path: 'profit', element: <ProjectProfitPage /> },
          { path: 'hours', element: <ProjectHoursPage /> },
        ],
      },
      {
        path: 'procurement',
        element: (
          <RequirePermission permission="procurement.view">
            <ProcurementLayout />
          </RequirePermission>
        ),
        children: [
          { index: true, element: <Navigate to="/procurement/requests" replace /> },
          { path: 'requests', element: <RequisitionsPage /> },
          { path: 'requests/:id', element: <RequisitionPage /> },
          { path: 'receive', element: <OpenOrdersPage /> },
          { path: 'receive/:id', element: <ReceiveOrderPage /> },
          { path: 'receipts', element: <GoodsReceiptsPage /> },
          { path: 'receipts/:id', element: <GoodsReceiptPage /> },
          {
            path: 'bills',
            element: (
              <RequirePermission permission="purchase.view">
                <BillCheckPage />
              </RequirePermission>
            ),
          },
          { path: 'suppliers', element: <SupplierScoresPage /> },
          {
            path: 'settings',
            element: (
              <RequirePermission permission="procurement.approve">
                <ProcurementSettingsPage />
              </RequirePermission>
            ),
          },
        ],
      },
      {
        path: 'job-work',
        element: (
          <RequirePermission permission="manufacturing.view">
            <JobWorkLayout />
          </RequirePermission>
        ),
        children: [
          { index: true, element: <Navigate to="/job-work/orders" replace /> },
          { path: 'orders', element: <JobOrdersPage /> },
          { path: 'orders/:id', element: <JobOrderPage /> },
          { path: 'out', element: <JobOutPage /> },
          { path: 'register', element: <JobRegisterPage /> },
          { path: 'challans/:id', element: <JobChallanPage /> },
        ],
      },
      {
        path: 'market-yard',
        element: (
          <RequirePermission permission="sales.view">
            <MarketYardLayout />
          </RequirePermission>
        ),
        children: [
          { index: true, element: <Navigate to="/market-yard/lots" replace /> },
          { path: 'lots', element: <YardLotsPage /> },
          { path: 'lots/:id', element: <YardLotPage /> },
          { path: 'to-bill', element: <YardToBillPage /> },
          {
            path: 'to-bill/:side/:partyId',
            element: (
              <RequirePermission permission="sales.approve">
                <YardMakeBillPage />
              </RequirePermission>
            ),
          },
          { path: 'bills', element: <YardBillsPage /> },
          { path: 'bills/:id', element: <YardBillPage /> },
          { path: 'register', element: <YardRegisterPage /> },
          { path: 'charges', element: <YardChargesPage /> },
        ],
      },
      {
        path: 'shares',
        element: (
          <RequirePermission permission="accounting.view">
            <SharesLayout />
          </RequirePermission>
        ),
        children: [
          { index: true, element: <Navigate to="/shares/holdings" replace /> },
          { path: 'holdings', element: <ShareHoldingsPage /> },
          { path: 'trades', element: <ShareTradesPage /> },
          {
            path: 'gains',
            element: (
              <RequirePermission permission="reports.view" allOf={PROFIT_FIGURE_KEYS}>
                <ShareGainsPage />
              </RequirePermission>
            ),
          },
          { path: 'scrips', element: <ScripsPage /> },
        ],
      },
      {
        path: 'trading-accounts',
        element: (
          <RequirePermission permission="accounting.view">
            <TradingAccountsLayout />
          </RequirePermission>
        ),
        children: [
          { index: true, element: <Navigate to="/trading-accounts/report" replace /> },
          {
            path: 'report',
            element: (
              <RequirePermission permission="reports.view" allOf={PROFIT_FIGURE_KEYS}>
                <TradingReportPage />
              </RequirePermission>
            ),
          },
          { path: 'lines', element: <TradingLinesPage /> },
          { path: 'items', element: <TradingItemsPage /> },
          { path: 'ledgers', element: <TradingLedgersPage /> },
        ],
      },
      {
        path: 'manufacturing',
        element: (
          <RequirePermission permission="manufacturing.view">
            <ManufacturingLayout />
          </RequirePermission>
        ),
        children: [
          { index: true, element: <Navigate to="/manufacturing/orders" replace /> },
          { path: 'orders', element: <WorkOrdersPage /> },
          { path: 'orders/:id', element: <WorkOrderPage /> },
          { path: 'recipes', element: <RecipesPage /> },
          { path: 'recipes/:id', element: <RecipePage /> },
          { path: 'report', element: <ProductionReportPage /> },
        ],
      },
      {
        path: 'pos',
        element: (
          <RequirePermission permission="pos.view">
            <PosLayout />
          </RequirePermission>
        ),
        children: [
          { index: true, element: <Navigate to="/pos/counter" replace /> },
          {
            path: 'counter',
            element: (
              <RequirePermission permission="pos.create">
                <CounterPage />
              </RequirePermission>
            ),
          },
          { path: 'sales', element: <PosSalesPage /> },
          { path: 'sales/:id', element: <PosSalePage /> },
          { path: 'shifts', element: <ShiftsPage /> },
          { path: 'shifts/:id', element: <ShiftPage /> },
          {
            path: 'report',
            element: (
              <RequirePermission permission="pos.export">
                <PosReportPage />
              </RequirePermission>
            ),
          },
          {
            path: 'settings',
            element: (
              <RequirePermission permission="pos.approve">
                <PosSettingsPage />
              </RequirePermission>
            ),
          },
        ],
      },
      {
        path: 'multicurrency',
        element: (
          <RequirePermission permission="multicurrency.view">
            <FxLayout />
          </RequirePermission>
        ),
        children: [
          { index: true, element: <Navigate to="/multicurrency/documents" replace /> },
          { path: 'documents', element: <FxDocumentsPage /> },
          {
            path: 'documents/new/:kind',
            element: (
              <RequirePermission permission="multicurrency.create">
                <FxDocumentFormPage />
              </RequirePermission>
            ),
          },
          { path: 'documents/:id', element: <FxDocumentPage /> },
          { path: 'outstanding', element: <FxOutstandingPage /> },
          {
            path: 'gains',
            element: (
              <RequirePermission permission="multicurrency.export">
                <FxGainsPage />
              </RequirePermission>
            ),
          },
          {
            path: 'exports',
            element: (
              <RequirePermission permission="multicurrency.export">
                <FxExportsPage />
              </RequirePermission>
            ),
          },
          { path: 'rates', element: <FxRatesPage /> },
        ],
      },
      {
        path: 'inventory',
        element: (
          <RequirePermission permission="inventory.view">
            <InventoryLayout />
          </RequirePermission>
        ),
        children: [
          { index: true, element: <Navigate to="/inventory/stock" replace /> },
          { path: 'stock', element: <StockPage /> },
          { path: 'stock/:itemId', element: <ItemLedgerPage /> },
          { path: 'reports', element: <Navigate to="/inventory/reports/low-stock" replace /> },
          { path: 'reports/valuation', element: <StockValuationPage /> },
          { path: 'reports/low-stock', element: <LowStockPage /> },
          { path: 'reports/speed', element: <StockSpeedPage /> },
          { path: 'transfers', element: <TransfersPage /> },
          {
            path: 'transfers/new',
            element: (
              <RequirePermission permission="inventory.create">
                <TransferPage />
              </RequirePermission>
            ),
          },
          { path: 'transfers/:id', element: <TransferPage /> },
          { path: 'adjustments', element: <AdjustmentsPage /> },
          {
            path: 'adjustments/new',
            element: (
              <RequirePermission permission="inventory.create">
                <AdjustmentPage />
              </RequirePermission>
            ),
          },
          { path: 'adjustments/:id', element: <AdjustmentPage /> },
          { path: 'batches', element: <BatchesPage /> },
          { path: 'batches/:id', element: <BatchPage /> },
          { path: 'counts', element: <StockCountsPage /> },
          { path: 'counts/:id', element: <StockCountPage /> },
          { path: 'barcodes', element: <BarcodesPage /> },
          { path: 'packing', element: <PackingPage /> },
          { path: 'items', element: <ItemsPage /> },
          { path: 'godowns', element: <GodownsPage /> },
        ],
      },
      {
        path: 'practice/overview',
        element: (
          <RequirePermission permission="company.view">
            <RequireMode mode="practice">
              <PracticeOverviewPage />
            </RequireMode>
          </RequirePermission>
        ),
      },
      {
        path: 'practice/statements',
        element: (
          <RequirePermission permission="statement.create">
            <RequireMode mode="practice">
              <PracticeStatementsPage />
            </RequireMode>
          </RequirePermission>
        ),
      },
      {
        path: 'practice/clients',
        element: (
          <RequirePermission permission="company.view">
            <RequireMode mode="practice">
              <PracticeClientsPage />
            </RequireMode>
          </RequirePermission>
        ),
      },
      {
        path: 'practice/papers',
        element: (
          <RequirePermission permission="portal.view">
            <RequireMode mode="practice">
              <PracticePapersLayout />
            </RequireMode>
          </RequirePermission>
        ),
        children: [
          { index: true, element: <PracticeInboxPage /> },
          { path: 'months', element: <PracticeMonthsPage /> },
          { path: 'months/:companyId', element: <PracticeCustomerMonthsPage /> },
          { path: 'customers', element: <PracticeCustomersPage /> },
        ],
      },
      {
        path: 'practice/sign-offs',
        element: (
          <RequirePermission permission="portal.edit">
            <RequireMode mode="practice">
              <Outlet />
            </RequireMode>
          </RequirePermission>
        ),
        children: [
          { index: true, element: <PracticeSignOffsPage /> },
          { path: ':companyId/:id', element: <PracticeSignOffPage /> },
        ],
      },
      {
        path: 'practice/review',
        element: (
          <RequirePermission permission="company.view">
            <RequireMode mode="practice">
              <Outlet />
            </RequireMode>
          </RequirePermission>
        ),
        children: [
          { index: true, element: <PracticeReviewPage /> },
          { path: ':companyId/:itemId', element: <PracticeReviewItemPage /> },
        ],
      },
      {
        path: 'practice/notices',
        element: (
          <RequirePermission permission="gst.view">
            <RequireMode mode="practice">
              <PracticeNoticesPage />
            </RequireMode>
          </RequirePermission>
        ),
      },
      {
        path: 'practice/gst',
        element: (
          <RequirePermission permission="company.view">
            <RequireMode mode="practice">
              <PracticeGstPage />
            </RequireMode>
          </RequirePermission>
        ),
      },
      {
        path: 'practice/fees',
        element: (
          <RequirePermission permission="settings.view">
            <RequireMode mode="practice">
              <PracticeFeesPage />
            </RequireMode>
          </RequirePermission>
        ),
      },
      {
        path: 'practice/gst-annual',
        element: (
          <RequirePermission permission="company.view">
            <RequireMode mode="practice">
              <PracticeGstAnnualPage />
            </RequireMode>
          </RequirePermission>
        ),
      },
      {
        path: 'practice/requests',
        element: (
          <RequirePermission permission="tasks.view">
            <RequireMode mode="practice">
              <Outlet />
            </RequireMode>
          </RequirePermission>
        ),
        children: [
          { index: true, element: <PracticeRequestsPage /> },
          { path: ':companyId/:requestId', element: <PracticeRequestPage /> },
        ],
      },
      {
        path: 'practice/year-end',
        element: (
          <RequirePermission permission="company.view">
            <RequireMode mode="practice">
              <PracticeYearEndPage />
            </RequireMode>
          </RequirePermission>
        ),
      },
      {
        path: 'practice/tasks',
        element: (
          <RequirePermission permission="tasks.view">
            <RequireMode mode="practice">
              <TasksLayout />
            </RequireMode>
          </RequirePermission>
        ),
        children: [
          { index: true, element: <TasksPage /> },
          { path: 'clients', element: <EveryClientPage /> },
          { path: 'repeating', element: <RepeatingWorkPage /> },
        ],
      },
      {
        path: 'practice/team',
        element: (
          <RequirePermission permission="users.view">
            <RequireMode mode="practice">
              <PracticeTeamPage />
            </RequireMode>
          </RequirePermission>
        ),
      },
      {
        path: 'practice/roles',
        element: (
          <RequirePermission permission="roles.view">
            <RequireMode mode="practice">
              <PracticeRolesPage />
            </RequireMode>
          </RequirePermission>
        ),
      },
      {
        path: 'practice/activity',
        element: (
          <RequirePermission permission="audit.view">
            <RequireMode mode="practice">
              <PracticeActivityPage />
            </RequireMode>
          </RequirePermission>
        ),
      },
      {
        path: 'settings',
        element: (
          <RequireMode mode="company">
            <SettingsLayout />
          </RequireMode>
        ),
        children: [
          {
            path: 'company',
            element: (
              <RequirePermission permission="company.view">
                <SettingsCompanyPage />
              </RequirePermission>
            ),
          },
          {
            path: 'users',
            element: (
              <RequirePermission permission="users.view">
                <SettingsUsersPage />
              </RequirePermission>
            ),
          },
          {
            path: 'roles',
            element: (
              <RequirePermission permission="roles.view">
                <SettingsRolesPage />
              </RequirePermission>
            ),
          },
          {
            path: 'access',
            element: (
              <RequirePermission permission="users.view">
                <SettingsAccessPage />
              </RequirePermission>
            ),
          },
          {
            path: 'documents',
            element: (
              <RequirePermission permission="settings.view">
                <SettingsDocumentsPage />
              </RequirePermission>
            ),
          },
          {
            path: 'entry-rules',
            element: (
              <RequirePermission permission="settings.view">
                <SettingsEntryRulesPage />
              </RequirePermission>
            ),
          },
          {
            path: 'printing',
            element: (
              <RequirePermission permission="settings.view">
                <SettingsPrintPage />
              </RequirePermission>
            ),
          },
          {
            path: 'review',
            element: (
              <RequirePermission permission="settings.view">
                <SettingsReviewPage />
              </RequirePermission>
            ),
          },
          {
            path: 'approval-rules',
            element: (
              <RequirePermission permission="settings.view">
                <SettingsApprovalRulesPage />
              </RequirePermission>
            ),
          },
          {
            path: 'numbering',
            element: (
              <RequirePermission permission="settings.view">
                <SettingsNumberingPage />
              </RequirePermission>
            ),
          },
          {
            path: 'features',
            element: (
              <RequirePermission permission="settings.view">
                <SettingsFeaturesPage />
              </RequirePermission>
            ),
          },
          {
            path: 'inventory',
            element: (
              <RequirePermission permission="inventory.view">
                <SettingsInventoryPage />
              </RequirePermission>
            ),
          },
          {
            path: 'language',
            element: (
              <RequirePermission permission="settings.view">
                <SettingsLanguagePage />
              </RequirePermission>
            ),
          },
          {
            path: 'billing',
            element: (
              <RequirePermission permission="settings.view">
                <SettingsBillingPage />
              </RequirePermission>
            ),
          },
          {
            path: 'refer',
            element: (
              <RequirePermission permission="settings.view">
                <SettingsReferPage />
              </RequirePermission>
            ),
          },
          {
            path: 'audit',
            element: (
              <RequirePermission permission="audit.view">
                <SettingsAuditPage />
              </RequirePermission>
            ),
          },
        ],
      },
      // The user's own alerts, from every company: login only, any mode (T-2601).
      { path: 'notifications', element: <NotificationsPage /> },
      // The All features directory: login only, any mode (T-4106 D1).
      { path: 'features', element: <FeatureDirectoryPage /> },
      // The helper (T-5304): login only, any mode; what it answers is limited by permission on the server.
      { path: 'ask', element: <AssistantPage /> },
      // Any other address: "not found" inside the shell (T-4006 D6). A signed-out visitor is sent to sign in first.
      { path: '*', element: <NotFoundPage /> },
    ]),
  },
]);

export function AppRouter() {
  // Opt in to the v7 behaviour now (it was a console warning on every load).
  return <RouterProvider router={router} future={{ v7_startTransition: true }} />;
}
