import { STATEMENT_FAILURE_CODES } from '@books/shared';
import type { StatementWarning } from '@books/shared';

import type { StatementT } from '../../../shared/i18n/index.js';

/**
 * The text for an upload's failure code (T-0504 D3): `statement:upload.failure.<CODE>`, and the
 * generic wording for an unknown or `null` code. `failureMessage` is never shown.
 */
export function uploadFailureText(t: StatementT, code: string | null, fallback?: 'COLUMN_MAPPING_REQUIRED'): string {
  const known = (STATEMENT_FAILURE_CODES as readonly string[]).includes(code ?? '');
  if (known) return t(`statement:upload.failure.${code as (typeof STATEMENT_FAILURE_CODES)[number]}`);
  return t(fallback ? `statement:upload.failure.${fallback}` : 'statement:upload.failure.generic');
}

/**
 * A warning with a `code` is translated from its params (T-0504 D4). A warning without one
 * (every parser warning, and engine rows stored before T-0502) returns `null`: the caller shows
 * its `message` as data under a translated heading.
 */
export function warningText(t: StatementT, warning: StatementWarning): string | null {
  const params = warning.params ?? {};
  switch (warning.code) {
    case 'ACCOUNT_NUMBER_MISMATCH':
      return t('statement:upload.warning.ACCOUNT_NUMBER_MISMATCH', {
        detectedLast4: params.detectedLast4 ?? '',
        accountLast4: params.accountLast4 ?? '',
      });
    case 'REMEMBERED_MAPPING_IGNORED':
      return t('statement:upload.warning.REMEMBERED_MAPPING_IGNORED');
    case 'READ_BY_AI':
      return t('statement:upload.warning.READ_BY_AI');
    default:
      return null;
  }
}
