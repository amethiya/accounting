import type { ZodIssue } from 'zod';

/**
 * Field-level validation codes (T-0502 D7). One catalogue for both sides:
 * shared Zod schemas use these as their `message`, so the client's
 * `zodResolver` and the API's error handler surface the SAME code, and a
 * locale file translates it once (`validation:code.<CODE>`). The wire value
 * is the key, verbatim, in SCREAMING_SNAKE.
 *
 * No English belongs in a shared schema. The English fallback lives in the
 * backend (`common/validation-messages.en.ts`) and is typed against this list.
 */
export const VALIDATION_CODES = {
  // Generic: what `toFieldIssue` derives from a built-in Zod issue.
  REQUIRED: 'REQUIRED',
  TYPE_INVALID: 'TYPE_INVALID',
  TOO_SHORT: 'TOO_SHORT',
  TOO_LONG: 'TOO_LONG',
  TOO_SMALL: 'TOO_SMALL',
  /** Strictly more than zero: what `TOO_SMALL` becomes when no lower bound came with it. */
  NOT_POSITIVE: 'NOT_POSITIVE',
  TOO_LARGE: 'TOO_LARGE',
  TOO_FEW: 'TOO_FEW',
  TOO_MANY: 'TOO_MANY',
  EMAIL_INVALID: 'EMAIL_INVALID',
  UUID_INVALID: 'UUID_INVALID',
  DATE_INVALID: 'DATE_INVALID',
  FORMAT_INVALID: 'FORMAT_INVALID',
  OPTION_INVALID: 'OPTION_INVALID',
  UNKNOWN_FIELD: 'UNKNOWN_FIELD',
  INVALID: 'INVALID',
  // Domain codes that replace custom English in schemas and services.
  ALREADY_EXISTS: 'ALREADY_EXISTS',
  EMPTY_PATCH: 'EMPTY_PATCH',
  GSTIN_INVALID: 'GSTIN_INVALID',
  PAN_INVALID: 'PAN_INVALID',
  IFSC_INVALID: 'IFSC_INVALID',
  PINCODE_INVALID: 'PINCODE_INVALID',
  PHONE_INVALID: 'PHONE_INVALID',
  STATE_CODE_INVALID: 'STATE_CODE_INVALID',
  DIGITS_ONLY: 'DIGITS_ONLY',
  MONEY_FORMAT_INVALID: 'MONEY_FORMAT_INVALID',
  RATE_FORMAT_INVALID: 'RATE_FORMAT_INVALID',
  // Q-ACC-01 A (T-0801).
  MONEY_NEGATIVE: 'MONEY_NEGATIVE',
  RATE_NEGATIVE: 'RATE_NEGATIVE',
  LINE_ONE_SIDE: 'LINE_ONE_SIDE',
  HSN_LENGTH_INVALID: 'HSN_LENGTH_INVALID',
  SAC_LENGTH_INVALID: 'SAC_LENGTH_INVALID',
  GSTIN_STATE_MISMATCH: 'GSTIN_STATE_MISMATCH',
  GSTIN_PAN_MISMATCH: 'GSTIN_PAN_MISMATCH',
  ACCOUNT_NUMBER_INVALID: 'ACCOUNT_NUMBER_INVALID',
  UNIT_INVALID: 'UNIT_INVALID',
  BARCODE_INVALID: 'BARCODE_INVALID',
  SAME_AS_UNIT: 'SAME_AS_UNIT',
  SCALE_DIGITS_TOTAL: 'SCALE_DIGITS_TOTAL',
  DATE_OUT_OF_RANGE: 'DATE_OUT_OF_RANGE',
  HSN_REQUIRED_FOR_GOODS: 'HSN_REQUIRED_FOR_GOODS',
  HSN_NOT_ALLOWED_FOR_SERVICE: 'HSN_NOT_ALLOWED_FOR_SERVICE',
  NATURE_MUST_MATCH_PARENT: 'NATURE_MUST_MATCH_PARENT',
  SELF_REFERENCE: 'SELF_REFERENCE',
  CYCLE: 'CYCLE',
  CHAIN_TOO_DEEP: 'CHAIN_TOO_DEEP',
  NOT_ALLOWED: 'NOT_ALLOWED',
  MERGE_TARGET_SAME: 'MERGE_TARGET_SAME',
  DATE_RANGE_INVALID: 'DATE_RANGE_INVALID',
  // Added by T-0502 (found by grep over the services' `fields:` literals).
  NOT_FOUND: 'NOT_FOUND',
  INACTIVE: 'INACTIVE',
  ALREADY_LINKED: 'ALREADY_LINKED',
  ALREADY_MERGED: 'ALREADY_MERGED',
  PERMISSION_REQUIRED: 'PERMISSION_REQUIRED',
  NAME_NO_LETTER: 'NAME_NO_LETTER',
  NAME_ONLY_SUFFIXES: 'NAME_ONLY_SUFFIXES',
  FILE_COUNT_INVALID: 'FILE_COUNT_INVALID',
  FILE_CONTENT_MISMATCH: 'FILE_CONTENT_MISMATCH',
  // Client-only: defined here so T-0503/T-0504 never have to edit this package.
  SELECTION_REQUIRED: 'SELECTION_REQUIRED',
  FILE_REQUIRED: 'FILE_REQUIRED',
  FILE_TYPE_UNSUPPORTED: 'FILE_TYPE_UNSUPPORTED',
  FILE_TOO_LARGE: 'FILE_TOO_LARGE',
  FILE_EMPTY: 'FILE_EMPTY',
} as const;

export type ValidationCode = (typeof VALIDATION_CODES)[keyof typeof VALIDATION_CODES];

/**
 * Params per validation code. A code absent here carries none. Values are
 * `string | number` only; the `{{var}}` names in the English fallback and in
 * every locale file must equal these keys.
 */
export interface ValidationParams {
  TYPE_INVALID: { expected: string };
  TOO_SHORT: { min: number };
  TOO_LONG: { max: number };
  TOO_SMALL: { min: number };
  TOO_LARGE: { max: number };
  TOO_FEW: { min: number };
  TOO_MANY: { max: number };
  UNKNOWN_FIELD: { keys: string };
  NATURE_MUST_MATCH_PARENT: { parentNature: string };
  CHAIN_TOO_DEEP: { max: number };
  NAME_ONLY_SUFFIXES: { name: string };
  FILE_CONTENT_MISMATCH: { fileType: string };
  FILE_TOO_LARGE: { maxMb: number };
}

/** A single field-level problem on the wire: a code and the values its wording needs. */
export interface FieldIssue {
  code: ValidationCode;
  params?: Record<string, string | number>;
}

const CODE_SET: ReadonlySet<string> = new Set(Object.values(VALIDATION_CODES));

export function isValidationCode(value: unknown): value is ValidationCode {
  return typeof value === 'string' && CODE_SET.has(value);
}

function issue(code: ValidationCode, params?: Record<string, string | number>): FieldIssue {
  return params ? { code, params } : { code };
}

function pickParams(raw: unknown): Record<string, string | number> | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const out: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === 'string' || typeof value === 'number') out[key] = value;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * Maps one Zod issue to a `FieldIssue` (T-0502 section C). Shared so the
 * API's error handler and the clients' error map use the same table.
 */
export function toFieldIssue(zodIssue: ZodIssue): FieldIssue {
  // A custom message that is itself a validation code wins, whatever the issue type.
  if (isValidationCode(zodIssue.message)) {
    if (zodIssue.code === 'custom') {
      const params = pickParams(zodIssue.params);
      if (zodIssue.message === VALIDATION_CODES.TOO_SMALL && params?.['min'] === undefined) return issue(VALIDATION_CODES.NOT_POSITIVE);
      return issue(zodIssue.message, params);
    }
    // `.max(n, TOO_LONG)` and friends: keep the bound the wording needs ({{max}}), when the
    // built-in mapping lands on the same code.
    const derived = fromIssueType(zodIssue);
    return derived.code === zodIssue.message ? derived : issue(zodIssue.message);
  }
  return fromIssueType(zodIssue);
}

function fromIssueType(zodIssue: ZodIssue): FieldIssue {
  switch (zodIssue.code) {
    case 'invalid_type':
      if (zodIssue.received === 'undefined') return issue(VALIDATION_CODES.REQUIRED);
      return issue(VALIDATION_CODES.TYPE_INVALID, { expected: String(zodIssue.expected) });
    case 'too_small': {
      const min = Number(zodIssue.minimum);
      if (zodIssue.type === 'string') {
        return min === 1 ? issue(VALIDATION_CODES.REQUIRED) : issue(VALIDATION_CODES.TOO_SHORT, { min });
      }
      if (zodIssue.type === 'number') return issue(VALIDATION_CODES.TOO_SMALL, { min });
      if (zodIssue.type === 'array' || zodIssue.type === 'set') return issue(VALIDATION_CODES.TOO_FEW, { min });
      return issue(VALIDATION_CODES.INVALID);
    }
    case 'too_big': {
      const max = Number(zodIssue.maximum);
      if (zodIssue.type === 'string') return issue(VALIDATION_CODES.TOO_LONG, { max });
      if (zodIssue.type === 'number') return issue(VALIDATION_CODES.TOO_LARGE, { max });
      if (zodIssue.type === 'array' || zodIssue.type === 'set') return issue(VALIDATION_CODES.TOO_MANY, { max });
      return issue(VALIDATION_CODES.INVALID);
    }
    case 'invalid_string':
      if (zodIssue.validation === 'email') return issue(VALIDATION_CODES.EMAIL_INVALID);
      if (zodIssue.validation === 'uuid') return issue(VALIDATION_CODES.UUID_INVALID);
      if (zodIssue.validation === 'datetime') return issue(VALIDATION_CODES.DATE_INVALID);
      return issue(VALIDATION_CODES.FORMAT_INVALID);
    case 'invalid_date':
      return issue(VALIDATION_CODES.DATE_INVALID);
    case 'invalid_enum_value':
    case 'invalid_literal':
    case 'invalid_union':
      return issue(VALIDATION_CODES.OPTION_INVALID);
    case 'unrecognized_keys':
      return issue(VALIDATION_CODES.UNKNOWN_FIELD, { keys: zodIssue.keys.join(', ') });
    default:
      return issue(VALIDATION_CODES.INVALID);
  }
}
