import type { FieldIssue, ValidationCode } from '@books/shared';

import { renderEn } from './error-catalog.js';

/**
 * English developer fallbacks for field-level validation codes (T-0502).
 * Same `{{var}}` syntax as i18next; each `{{var}}` is a key of
 * `ValidationParams[code]`. The UI translates `validation:code.<CODE>` and
 * never renders this text; it feeds the envelope's `fields` for `curl` and logs.
 */
export const VALIDATION_MESSAGES_EN = {
  REQUIRED: 'Required.',
  TYPE_INVALID: 'Expected {{expected}}.',
  TOO_SHORT: 'Must be at least {{min}} characters.',
  TOO_LONG: 'Must be at most {{max}} characters.',
  TOO_SMALL: 'Must be at least {{min}}.',
  TOO_LARGE: 'Must be at most {{max}}.',
  NOT_POSITIVE: 'Must be more than 0.',
  TOO_FEW: 'Must contain at least {{min}} items.',
  TOO_MANY: 'Must contain at most {{max}} items.',
  EMAIL_INVALID: 'Must be a valid email address.',
  UUID_INVALID: 'Must be a UUID.',
  DATE_INVALID: 'Must be a valid date.',
  FORMAT_INVALID: 'Invalid format.',
  OPTION_INVALID: 'Not an allowed value.',
  UNKNOWN_FIELD: 'Unknown field(s): {{keys}}.',
  INVALID: 'Invalid value.',
  ALREADY_EXISTS: 'already exists',
  EMPTY_PATCH: 'Nothing to update.',
  GSTIN_INVALID: 'Must be a 15-character GSTIN in the standard format.',
  PAN_INVALID: 'Must be a 10-character PAN in the standard format.',
  IFSC_INVALID: 'Must be a valid IFSC (4 letters, a zero, 6 letters or digits).',
  PINCODE_INVALID: 'Must be a valid PIN code.',
  PHONE_INVALID: 'Must be a valid phone number.',
  STATE_CODE_INVALID: 'Must be the two-digit GST code of a state.',
  DIGITS_ONLY: 'Must be digits only.',
  MONEY_FORMAT_INVALID: 'Must be a decimal amount with at most 2 decimal places.',
  RATE_FORMAT_INVALID: 'Must be a decimal rate with at most 4 decimal places.',
  MONEY_NEGATIVE: 'An amount cannot be negative. Use the Dr/Cr side instead.',
  RATE_NEGATIVE: 'A rate or quantity cannot be negative.',
  LINE_ONE_SIDE: 'A line must have either a debit or a credit, not both and not neither.',
  HSN_LENGTH_INVALID: 'Must be 4, 6 or 8 digits for kind "hsn".',
  SAC_LENGTH_INVALID: 'Must be exactly 6 digits for kind "sac".',
  GSTIN_STATE_MISMATCH: 'The GSTIN and the state code must match.',
  GSTIN_PAN_MISMATCH: 'The PAN must be the same as characters 3 to 12 of the GSTIN.',
  ACCOUNT_NUMBER_INVALID: 'An account number has 9 to 18 digits.',
  BARCODE_INVALID: 'A barcode can hold English letters, digits and signs only.',
  SAME_AS_UNIT: 'The second unit must differ from the first.',
  SCALE_DIGITS_TOTAL: 'The starting digits, item digits and value digits must add up to 12.',
  UNIT_INVALID: 'A unit needs at least one letter, such as PCS or KG.',
  DATE_OUT_OF_RANGE: 'Check this date. It is too far in the past or the future.',
  HSN_REQUIRED_FOR_GOODS: 'Required when itemType is "goods".',
  HSN_NOT_ALLOWED_FOR_SERVICE: 'Must be a SAC code (4 or 6 digits, starting with 99) when itemType is "service".',
  NATURE_MUST_MATCH_PARENT: "Must equal the parent group's nature (\"{{parentNature}}\").",
  SELF_REFERENCE: 'Cannot reference itself.',
  CYCLE: 'Would create a cycle back to this group.',
  CHAIN_TOO_DEEP: 'Chain depth exceeds {{max}} hops.',
  NOT_ALLOWED: 'Not allowed here.',
  MERGE_TARGET_SAME: 'Choose a different party.',
  DATE_RANGE_INVALID: 'dateFrom must not be after dateTo.',
  NOT_FOUND: 'Not found.',
  INACTIVE: 'Inactive.',
  ALREADY_LINKED: 'Already linked.',
  ALREADY_MERGED: 'This party was merged.',
  PERMISSION_REQUIRED: 'A permission is required for this.',
  NAME_NO_LETTER: 'Name must contain at least one letter.',
  NAME_ONLY_SUFFIXES: "'{{name}}' has no distinguishing name once company suffixes are removed.",
  FILE_COUNT_INVALID: 'Send exactly one file.',
  FILE_CONTENT_MISMATCH: "The file's content does not look like a .{{fileType}} file.",
  SELECTION_REQUIRED: 'Choose an option.',
  FILE_REQUIRED: 'A file is required.',
  FILE_TYPE_UNSUPPORTED: 'This file type is not supported.',
  FILE_TOO_LARGE: 'The file is larger than {{maxMb}} MB.',
  FILE_EMPTY: 'The file is empty.',
} as const satisfies { [C in ValidationCode]: string };

export function renderValidationEn(issue: FieldIssue, onMissing?: (name: string) => void): string {
  return renderEn(VALIDATION_MESSAGES_EN[issue.code], issue.params, onMissing);
}

/** English `fields` (path -> messages) from `fieldIssues`: same paths, same order. */
export function fieldsFromIssues(fieldIssues: Record<string, FieldIssue[]>): Record<string, string[]> {
  const fields: Record<string, string[]> = {};
  for (const [path, issues] of Object.entries(fieldIssues)) {
    fields[path] = issues.map((issue) => renderValidationEn(issue));
  }
  return fields;
}
