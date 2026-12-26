/** The portal's typed `useTranslation`. Keys are checked against the English files
 * (`i18next.d.ts`), so a typo fails `pnpm typecheck`. A thin re-export, so the hook's
 * generics stay exactly react-i18next's. */
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';

export { useTranslation as useAppTranslation };

/** Namespaces every Masters screen reads (T-0503): its own strings, the enum labels, and the generic actions. */
export const MASTERS_NAMESPACES = ['masters', 'enums', 'common'] as const;

/** `t` as the Masters screens and their entity helpers receive it. Keys are written with the namespace prefix. */
export type MastersT = TFunction<typeof MASTERS_NAMESPACES>;

export function useMastersTranslation() {
  return useTranslation(MASTERS_NAMESPACES);
}

/** Namespaces every Statement screen reads (T-0504): its own strings, enum labels, generic actions, and the Masters party field labels it reuses. */
export const STATEMENT_NAMESPACES = ['statement', 'enums', 'common', 'masters', 'validation'] as const;

/** `t` as the Statement screens and their entity helpers receive it. Keys are written with the namespace prefix. */
export type StatementT = TFunction<typeof STATEMENT_NAMESPACES>;

export function useStatementTranslation() {
  return useTranslation(STATEMENT_NAMESPACES);
}

/** Namespaces every Accounting screen reads (T-0805): its own strings, enum labels, generic actions, field-error codes and the Masters labels it shares. */
export const ACCOUNTING_NAMESPACES = ['accounting', 'enums', 'common', 'masters', 'validation'] as const;

/** `t` as the Accounting screens and their entity helpers receive it. Keys are written with the namespace prefix. */
export type AccountingT = TFunction<typeof ACCOUNTING_NAMESPACES>;

export function useAccountingTranslation() {
  return useTranslation(ACCOUNTING_NAMESPACES);
}

/** Namespaces the users, team and invitation screens read (T-0705): their own strings, enum labels, generic actions and field-error codes. */
export const USERS_NAMESPACES = ['users', 'enums', 'common', 'validation'] as const;

/** `t` as the users screens and their entity helpers receive it. */
export type UsersT = TFunction<typeof USERS_NAMESPACES>;

export function useUsersTranslation() {
  return useTranslation(USERS_NAMESPACES);
}

/** Namespaces the company profile screen reads (T-0706): its own strings, enum labels, generic actions, field-error codes and error reasons. */
export const COMPANY_NAMESPACES = ['company', 'enums', 'common', 'validation', 'errors'] as const;

/** `t` as the company profile screen and its helpers receive it. */
export type CompanyT = TFunction<typeof COMPANY_NAMESPACES>;

export function useCompanyTranslation() {
  return useTranslation(COMPANY_NAMESPACES);
}

/** Namespaces the company settings and number series screens read (T-0903): their own strings, enum labels, generic actions, field-error codes and error reasons. */
export const SETTINGS_NAMESPACES = ['settings', 'enums', 'common', 'validation', 'errors'] as const;

/** `t` as the settings screens and their helpers receive it. */
export type SettingsT = TFunction<typeof SETTINGS_NAMESPACES>;

export function useSettingsTranslation() {
  return useTranslation(SETTINGS_NAMESPACES);
}

/** Namespaces the review pipeline's author screens read (T-1005): its own strings, the accounting ones the voucher page shares, enum labels, generic actions and error reasons. */
export const REVIEW_NAMESPACES = ['review', 'accounting', 'enums', 'common', 'errors', 'expenses'] as const;

/** `t` as the review widgets and their helpers receive it. Keys are written with the namespace prefix. */
export type ReviewT = TFunction<typeof REVIEW_NAMESPACES>;

export function useReviewTranslation() {
  return useTranslation(REVIEW_NAMESPACES);
}

/** Namespaces the inventory screens read (T-1207): their own strings, enum labels, generic actions, field-error codes, error reasons and the Masters item labels the item form shares. */
export const INVENTORY_NAMESPACES = ['inventory', 'enums', 'common', 'validation', 'errors', 'masters'] as const;

/** `t` as the inventory screens and their entity helpers receive it. Keys are written with the namespace prefix. */
export type InventoryT = TFunction<typeof INVENTORY_NAMESPACES>;

export function useInventoryTranslation() {
  return useTranslation(INVENTORY_NAMESPACES);
}

/** Namespaces the Sales screens read (T-1311): their own strings, enum labels, generic actions, field-error codes, error reasons and the Masters, review and accounting labels they share. */
export const SALES_NAMESPACES = ['sales', 'enums', 'common', 'validation', 'errors', 'masters', 'review', 'accounting'] as const;

/** `t` as the Sales screens and their entity helpers receive it. Keys are written with the namespace prefix. */
export type SalesT = TFunction<typeof SALES_NAMESPACES>;

export function useSalesTranslation() {
  return useTranslation(SALES_NAMESPACES);
}

/** Namespaces the Purchase screens read (T-1411): their own strings, enum labels, generic actions, field-error codes, error reasons and the Masters, review and accounting labels they share. */
export const PURCHASE_NAMESPACES = ['purchase', 'enums', 'common', 'validation', 'errors', 'masters', 'review', 'accounting'] as const;

/** `t` as the Purchase screens and their entity helpers receive it. Keys are written with the namespace prefix. */
export type PurchaseT = TFunction<typeof PURCHASE_NAMESPACES>;

export function usePurchaseTranslation() {
  return useTranslation(PURCHASE_NAMESPACES);
}

/** Namespaces the Expenses screens read (T-1511): their own strings, enum labels, generic actions, field-error codes, error reasons and the Masters, review and accounting labels they share. */
export const EXPENSES_NAMESPACES = ['expenses', 'enums', 'common', 'validation', 'errors', 'masters', 'review', 'accounting'] as const;

/** `t` as the Expenses screens and their entity helpers receive it. Keys are written with the namespace prefix. */
export type ExpensesT = TFunction<typeof EXPENSES_NAMESPACES>;

export function useExpensesTranslation() {
  return useTranslation(EXPENSES_NAMESPACES);
}

/** Namespaces the Banking screens read (T-1611): their own strings, enum labels, generic actions, field-error codes, error reasons and the Masters, review and accounting labels they share. */
export const BANKING_NAMESPACES = ['banking', 'enums', 'common', 'validation', 'errors', 'masters', 'review', 'accounting'] as const;

/** `t` as the Banking screens and their entity helpers receive it. Keys are written with the namespace prefix. */
export type BankingT = TFunction<typeof BANKING_NAMESPACES>;

export function useBankingTranslation() {
  return useTranslation(BANKING_NAMESPACES);
}

/** Namespaces the Group reports screens read (T-5303): their own strings, plus the statement row names and warnings of `reports`. */
export const GROUP_REPORTS_NAMESPACES = ['groupReports', 'reports', 'common', 'errors'] as const;

export function useGroupReportsTranslation() {
  return useTranslation(GROUP_REPORTS_NAMESPACES);
}

/** Namespaces the Ask for help screen reads (T-5304). */
export const ROLES_NAMESPACES = ['roles', 'common', 'errors'] as const;

export function useRolesTranslation() {
  return useTranslation(ROLES_NAMESPACES);
}

export const ASSISTANT_NAMESPACES = ['assistant', 'common', 'errors'] as const;

export function useAssistantTranslation() {
  return useTranslation(ASSISTANT_NAMESPACES);
}

/** Namespaces the Budgets screens read (T-5302): their own strings, generic actions, field-error codes and error reasons. */
export const BUDGETS_NAMESPACES = ['budgets', 'common', 'validation', 'errors'] as const;

export function useBudgetsTranslation() {
  return useTranslation(BUDGETS_NAMESPACES);
}

/** Namespaces the Requests & queries screens read (T-1811): their own strings, enum labels, generic actions, error reasons and the review labels a linked document shares. */
export const REQUESTS_NAMESPACES = ['requests', 'enums', 'common', 'errors', 'review'] as const;

/** `t` as the Requests screens and their entity helpers receive it. Keys are written with the namespace prefix. */
export type RequestsT = TFunction<typeof REQUESTS_NAMESPACES>;

export function useRequestsTranslation() {
  return useTranslation(REQUESTS_NAMESPACES);
}

/** Namespaces the firm's Tasks screens read (T-2611): their own strings, generic actions and error reasons. */
export const TASKS_NAMESPACES = ['tasks', 'common', 'errors'] as const;

export function useTasksTranslation() {
  return useTranslation(TASKS_NAMESPACES);
}

/** Namespaces the Client fees screen reads (T-5802): its own strings, generic actions, field-error codes and error reasons. */
export const FIRM_FEES_NAMESPACES = ['firmFees', 'common', 'validation', 'errors'] as const;

export function useFirmFeesTranslation() {
  return useTranslation(FIRM_FEES_NAMESPACES);
}

/** Namespaces the GST screens read (T-1911): their own strings, enum labels, generic actions, field-error codes and error reasons. */
export const GST_NAMESPACES = ['gst', 'enums', 'common', 'validation', 'errors'] as const;

/** `t` as the GST screens and their entity helpers receive it. Keys are written with the namespace prefix. */
export type GstT = TFunction<typeof GST_NAMESPACES>;

export function useGstTranslation() {
  return useTranslation(GST_NAMESPACES);
}

/** Namespaces the Files screen reads (T-2601): its own strings, generic actions and error reasons. */
export const FILES_NAMESPACES = ['files', 'common', 'errors'] as const;

/** `t` as the Files screen and its helpers receive it. Keys are written with the namespace prefix. */
export type FilesT = TFunction<typeof FILES_NAMESPACES>;

export function useFilesTranslation() {
  return useTranslation(FILES_NAMESPACES);
}

/** Namespaces the year-end closing screens read (T-2011): their own strings, enum labels, generic actions and error reasons. */
export const YEAR_END_NAMESPACES = ['yearEnd', 'enums', 'common', 'errors'] as const;

/** `t` as the year-end screens and their entity helpers receive it. Keys are written with the namespace prefix. */
export type YearEndT = TFunction<typeof YEAR_END_NAMESPACES>;

export function useYearEndTranslation() {
  return useTranslation(YEAR_END_NAMESPACES);
}

/** Namespaces the Assets screens read: their own strings, enum labels, generic actions, field-error codes and error reasons. */
export const ASSETS_NAMESPACES = ['assets', 'enums', 'common', 'validation', 'errors'] as const;

/** `t` as the Assets screens receive it. Keys are written with the namespace prefix. */
export type AssetsT = TFunction<typeof ASSETS_NAMESPACES>;

export function useAssetsTranslation() {
  return useTranslation(ASSETS_NAMESPACES);
}

/** Namespaces the Small suppliers screens read: their own strings, enum labels, generic actions, field-error codes and error reasons. */
export const SMALL_SUPPLIERS_NAMESPACES = ['smallSuppliers', 'enums', 'common', 'validation', 'errors'] as const;

/** `t` as the Small suppliers screens receive it. Keys are written with the namespace prefix. */
export type SmallSuppliersT = TFunction<typeof SMALL_SUPPLIERS_NAMESPACES>;

export function useSmallSuppliersTranslation() {
  return useTranslation(SMALL_SUPPLIERS_NAMESPACES);
}

/** Namespaces the Tax notices screens read: their own strings, enum labels, generic actions, field-error codes and error reasons. */
export const NOTICES_NAMESPACES = ['notices', 'files', 'enums', 'common', 'validation', 'errors'] as const;

/** `t` as the Tax notices screens receive it. Keys are written with the namespace prefix. */
export type NoticesT = TFunction<typeof NOTICES_NAMESPACES>;

export function useNoticesTranslation() {
  return useTranslation(NOTICES_NAMESPACES);
}

/** Namespaces the Cash plan screens read: their own strings, enum labels, generic actions, field-error codes and error reasons. */
export const CASH_PLAN_NAMESPACES = ['cashPlan', 'enums', 'common', 'validation', 'errors'] as const;

/** `t` as the Cash plan screens receive it. Keys are written with the namespace prefix. */
export type CashPlanT = TFunction<typeof CASH_PLAN_NAMESPACES>;

export function useCashPlanTranslation() {
  return useTranslation(CASH_PLAN_NAMESPACES);
}

/** Namespaces the Loans screens read: their own strings, enum labels, generic actions, field-error codes and error reasons. */
export const LOANS_NAMESPACES = ['loans', 'enums', 'common', 'validation', 'errors'] as const;

/** `t` as the Loans screens receive it. Keys are written with the namespace prefix. */
export type LoansT = TFunction<typeof LOANS_NAMESPACES>;

export function useLoansTranslation() {
  return useTranslation(LOANS_NAMESPACES);
}

/** Namespaces the Leads screens read: their own strings, enum labels, generic actions, field-error codes and error reasons. */
export const LEADS_NAMESPACES = ['leads', 'enums', 'common', 'validation', 'errors'] as const;

/** `t` as the Leads screens receive it. Keys are written with the namespace prefix. */
export type LeadsT = TFunction<typeof LEADS_NAMESPACES>;

export function useLeadsTranslation() {
  return useTranslation(LEADS_NAMESPACES);
}

/** Namespaces the TDS and TCS screens read (T-4902): their own strings, generic actions and error reasons. */
export const TDS_NAMESPACES = ['tds', 'common', 'errors'] as const;

export function useTdsTranslation() {
  return useTranslation(TDS_NAMESPACES);
}

/** Namespaces the screens that move books in and out read (T-2103): their own strings, enum labels, generic actions and error reasons. */
export const BOOK_IMPORT_NAMESPACES = ['bookImport', 'enums', 'common', 'errors'] as const;

/** `t` as the book import screens receive it. Keys are written with the namespace prefix. */
export type BookImportT = TFunction<typeof BOOK_IMPORT_NAMESPACES>;

export function useBookImportTranslation() {
  return useTranslation(BOOK_IMPORT_NAMESPACES);
}

/** Namespaces the Payroll screens read: their own strings, enum labels, generic actions, field-error codes and error reasons. */
export const PAYROLL_NAMESPACES = ['payroll', 'enums', 'common', 'validation', 'errors'] as const;

/** `t` as the Payroll screens receive it. Keys are written with the namespace prefix. */
export type PayrollT = TFunction<typeof PAYROLL_NAMESPACES>;

export function usePayrollTranslation() {
  return useTranslation(PAYROLL_NAMESPACES);
}

/** Namespaces the Projects screens read: their own strings, enum labels, generic actions, field-error codes and error reasons. */
export const PROJECTS_NAMESPACES = ['projects', 'enums', 'common', 'validation', 'errors'] as const;

/** `t` as the Projects screens receive it. Keys are written with the namespace prefix. */
export type ProjectsT = TFunction<typeof PROJECTS_NAMESPACES>;

export function useProjectsTranslation() {
  return useTranslation(PROJECTS_NAMESPACES);
}

/** Namespaces the Procurement screens read: their own strings, enum labels, generic actions, field-error codes and error reasons. */
export const PROCUREMENT_NAMESPACES = ['procurement', 'enums', 'common', 'validation', 'errors'] as const;

/** `t` as the Procurement screens receive it. Keys are written with the namespace prefix. */
export type ProcurementT = TFunction<typeof PROCUREMENT_NAMESPACES>;

export function useProcurementTranslation() {
  return useTranslation(PROCUREMENT_NAMESPACES);
}

/** Namespaces the Manufacturing screens read: their own strings, enum labels, generic actions, field-error codes and error reasons. */
export const MANUFACTURING_NAMESPACES = ['manufacturing', 'enums', 'common', 'validation', 'errors'] as const;

/** `t` as the Manufacturing screens receive it. Keys are written with the namespace prefix. */
export type ManufacturingT = TFunction<typeof MANUFACTURING_NAMESPACES>;

export function useManufacturingTranslation() {
  return useTranslation(MANUFACTURING_NAMESPACES);
}

/** Namespaces the Job work screens read: their own strings, enum labels, generic actions, field-error codes and error reasons. */
export const JOB_WORK_NAMESPACES = ['jobWork', 'enums', 'common', 'validation', 'errors'] as const;

/** `t` as the Job work screens receive it. Keys are written with the namespace prefix. */
export type JobWorkT = TFunction<typeof JOB_WORK_NAMESPACES>;

export function useJobWorkTranslation() {
  return useTranslation(JOB_WORK_NAMESPACES);
}

/** Namespaces the Pos screens read: their own strings, enum labels, generic actions, field-error codes and error reasons. */
export const POS_NAMESPACES = ['pos', 'enums', 'common', 'validation', 'errors'] as const;

/** `t` as the Pos screens receive it. Keys are written with the namespace prefix. */
export type PosT = TFunction<typeof POS_NAMESPACES>;

export function usePosTranslation() {
  return useTranslation(POS_NAMESPACES);
}

/** Namespaces the Fx screens read: their own strings, enum labels, generic actions, field-error codes and error reasons. */
export const MULTICURRENCY_NAMESPACES = ['multicurrency', 'enums', 'common', 'validation', 'errors'] as const;

/** `t` as the Fx screens receive it. Keys are written with the namespace prefix. */
export type FxT = TFunction<typeof MULTICURRENCY_NAMESPACES>;

export function useFxTranslation() {
  return useTranslation(MULTICURRENCY_NAMESPACES);
}

/** Namespaces the Trading accounts screens read: their own strings, enum labels, generic actions, field-error codes and error reasons. */
export const TRADING_ACCOUNTS_NAMESPACES = ['tradingAccounts', 'enums', 'common', 'validation', 'errors'] as const;

/** `t` as the Trading accounts screens receive it. Keys are written with the namespace prefix. */
export type TradingAccountsT = TFunction<typeof TRADING_ACCOUNTS_NAMESPACES>;

export function useTradingAccountsTranslation() {
  return useTranslation(TRADING_ACCOUNTS_NAMESPACES);
}

/** Namespaces the Shares screens read: their own strings, enum labels, generic actions, field-error codes and error reasons. */
export const SHARES_NAMESPACES = ['shares', 'enums', 'common', 'validation', 'errors'] as const;

/** `t` as the Shares screens receive it. Keys are written with the namespace prefix. */
export type SharesT = TFunction<typeof SHARES_NAMESPACES>;

export function useSharesTranslation() {
  return useTranslation(SHARES_NAMESPACES);
}

/** Namespaces the Market yard screens read: their own strings, enum labels, generic actions, field-error codes and error reasons. */
export const MARKET_YARD_NAMESPACES = ['marketYard', 'enums', 'common', 'validation', 'errors'] as const;

/** `t` as the Market yard screens receive it. Keys are written with the namespace prefix. */
export type MarketYardT = TFunction<typeof MARKET_YARD_NAMESPACES>;

export function useMarketYardTranslation() {
  return useTranslation(MARKET_YARD_NAMESPACES);
}
