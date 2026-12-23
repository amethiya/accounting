/**
 * The only file that reaches into the web portal's source. These modules are plain data or plain
 * string functions with no React and no browser APIs, and the phone must say and format things exactly
 * as the web does, so they are read from there and not copied. Move them to `packages/` if a third
 * client ever needs them.
 */
export { default as brandFile } from '../../../web/src/app/theme/brands/default.json';
export { formatDate, isIsoDate } from '../../../web/src/shared/lib/dates.js';
export { formatIssueParams } from '../../../web/src/shared/lib/issueParams.js';
export { compareMoney, formatMoney, formatMoneyCompact, formatQuantity } from '../../../web/src/shared/lib/money.js';

import accountingEn from '../../../web/src/shared/i18n/locales/en/accounting.json';
import commonEn from '../../../web/src/shared/i18n/locales/en/common.json';
import enumsEn from '../../../web/src/shared/i18n/locales/en/enums.json';
import errorsEn from '../../../web/src/shared/i18n/locales/en/errors.json';
import expensesEn from '../../../web/src/shared/i18n/locales/en/expenses.json';
import reviewEn from '../../../web/src/shared/i18n/locales/en/review.json';
import accountingHi from '../../../web/src/shared/i18n/locales/hi/accounting.json';
import commonHi from '../../../web/src/shared/i18n/locales/hi/common.json';
import enumsHi from '../../../web/src/shared/i18n/locales/hi/enums.json';
import errorsHi from '../../../web/src/shared/i18n/locales/hi/errors.json';
import expensesHi from '../../../web/src/shared/i18n/locales/hi/expenses.json';
import reviewHi from '../../../web/src/shared/i18n/locales/hi/review.json';

export const webWording = {
  en: { accounting: accountingEn, common: commonEn, enums: enumsEn, errors: errorsEn, expenses: expensesEn, review: reviewEn },
  hi: { accounting: accountingHi, common: commonHi, enums: enumsHi, errors: errorsHi, expenses: expensesHi, review: reviewHi },
};
