export { i18n } from './instance.js';
export { initI18n, PRELOAD_NAMESPACES } from './init.js';
export { DEFAULT_LOCALE, SUPPORTED_LOCALES, enabledLocales, isEnabledLocale, isPersistedLocale } from './locales.js';
export type { LocaleCode, PersistedLocale, SupportedLocale } from './locales.js';
export { LOCALE_STORAGE_KEY, applyDefaultLocale, htmlLang, resolveInitialLocale, setLocale, syncDocument } from './preference.js';
export { ALLOW_SERVER_MESSAGE_FALLBACK, translateApiError, translateApiFieldError, translateFieldIssue } from './errors.js';
export { buildUiText } from './uiText.js';
export { formRuntime } from './formRuntime.js';
export {
  ACCOUNTING_NAMESPACES,
  BANKING_NAMESPACES,
  BOOK_IMPORT_NAMESPACES,
  useBankingTranslation,
  COMPANY_NAMESPACES,
  INVENTORY_NAMESPACES,
  MASTERS_NAMESPACES,
  EXPENSES_NAMESPACES,
  FILES_NAMESPACES,
  PURCHASE_NAMESPACES,
  REQUESTS_NAMESPACES,
  REVIEW_NAMESPACES,
  SALES_NAMESPACES,
  SETTINGS_NAMESPACES,
  STATEMENT_NAMESPACES,
  TASKS_NAMESPACES,
  USERS_NAMESPACES,
  ASSETS_NAMESPACES,
  useAssetsTranslation,
  LOANS_NAMESPACES,
  useLoansTranslation,
  LEADS_NAMESPACES,
  useLeadsTranslation,
  PAYROLL_NAMESPACES,
  usePayrollTranslation,
  PROJECTS_NAMESPACES,
  useProjectsTranslation,
  PROCUREMENT_NAMESPACES,
  useProcurementTranslation,
  MANUFACTURING_NAMESPACES,
  useManufacturingTranslation,
  POS_NAMESPACES,
  usePosTranslation,
  MULTICURRENCY_NAMESPACES,
  useFxTranslation,
  useAccountingTranslation,
  useAssistantTranslation,
  useRolesTranslation,
  useBudgetsTranslation,
  useGroupReportsTranslation,
  useBookImportTranslation,
  useCompanyTranslation,
  useFilesTranslation,
  useGstTranslation,
  useTdsTranslation,
  useInventoryTranslation,
  useAppTranslation,
  useMastersTranslation,
  useExpensesTranslation,
  usePurchaseTranslation,
  useRequestsTranslation,
  useReviewTranslation,
  useSalesTranslation,
  useSettingsTranslation,
  useStatementTranslation,
  useTasksTranslation,
  useUsersTranslation,
  useYearEndTranslation,
  YEAR_END_NAMESPACES,
} from './useAppTranslation.js';
export type { AssetsT, LoansT, LeadsT, PayrollT, ProjectsT, ProcurementT, ManufacturingT, PosT, FxT, AccountingT, BankingT, CompanyT, ExpensesT, GstT, InventoryT, MastersT, PurchaseT, RequestsT, ReviewT, SalesT, SettingsT, StatementT, UsersT, FilesT, YearEndT, BookImportT } from './useAppTranslation.js';
export { decodeFieldIssue, encodeFieldIssue, translateFieldToken, useFieldErrorText, zodIssueToken } from './fieldErrors.js';
export { enumLabel, stateName } from './enums.js';
export type { AnyT, EnumName, EnumValues } from './enums.js';
export { installZodErrorMap } from './zodErrorMap.js';
