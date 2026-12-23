export { i18n } from './instance.js';
export { initI18n, PRELOAD_NAMESPACES } from './init.js';
export { DEFAULT_LOCALE, SUPPORTED_LOCALES, enabledLocales, isEnabledLocale, isPersistedLocale } from './locales.js';
export type { LocaleCode, PersistedLocale, SupportedLocale } from './locales.js';
export { LOCALE_STORAGE_KEY, applyDefaultLocale, htmlLang, resolveInitialLocale, setLocale, syncDocument } from './preference.js';
export { ALLOW_SERVER_MESSAGE_FALLBACK, translateApiError, translateApiFieldError, translateFieldIssue } from './errors.js';
export { buildUiText } from './uiText.js';
export {
  ACCOUNTING_NAMESPACES,
  BANKING_NAMESPACES,
  useBankingTranslation,
  COMPANY_NAMESPACES,
  INVENTORY_NAMESPACES,
  MASTERS_NAMESPACES,
  EXPENSES_NAMESPACES,
  PURCHASE_NAMESPACES,
  REQUESTS_NAMESPACES,
  REVIEW_NAMESPACES,
  SALES_NAMESPACES,
  SETTINGS_NAMESPACES,
  STATEMENT_NAMESPACES,
  USERS_NAMESPACES,
  ASSETS_NAMESPACES,
  useAssetsTranslation,
  LOANS_NAMESPACES,
  useLoansTranslation,
  LEADS_NAMESPACES,
  useLeadsTranslation,
  useAccountingTranslation,
  useCompanyTranslation,
  useGstTranslation,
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
  useUsersTranslation,
} from './useAppTranslation.js';
export type { AssetsT, LoansT, LeadsT, AccountingT, BankingT, CompanyT, ExpensesT, GstT, InventoryT, MastersT, PurchaseT, RequestsT, ReviewT, SalesT, SettingsT, StatementT, UsersT } from './useAppTranslation.js';
export { decodeFieldIssue, encodeFieldIssue, translateFieldToken, useFieldErrorText, zodIssueToken } from './fieldErrors.js';
export { enumLabel, stateName } from './enums.js';
export type { AnyT, EnumName, EnumValues } from './enums.js';
export { installZodErrorMap } from './zodErrorMap.js';
