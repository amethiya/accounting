import type { FieldIssue } from '@books/shared';
/**
 * English developer fallbacks for field-level validation codes (T-0502).
 * Same `{{var}}` syntax as i18next; each `{{var}}` is a key of
 * `ValidationParams[code]`. The UI translates `validation:code.<CODE>` and
 * never renders this text; it feeds the envelope's `fields` for `curl` and logs.
 */
export declare const VALIDATION_MESSAGES_EN: {
    readonly REQUIRED: "Required.";
    readonly TYPE_INVALID: "Expected {{expected}}.";
    readonly TOO_SHORT: "Must be at least {{min}} characters.";
    readonly TOO_LONG: "Must be at most {{max}} characters.";
    readonly TOO_SMALL: "Must be at least {{min}}.";
    readonly TOO_LARGE: "Must be at most {{max}}.";
    readonly TOO_FEW: "Must contain at least {{min}} items.";
    readonly TOO_MANY: "Must contain at most {{max}} items.";
    readonly EMAIL_INVALID: "Must be a valid email address.";
    readonly UUID_INVALID: "Must be a UUID.";
    readonly DATE_INVALID: "Must be a valid date.";
    readonly FORMAT_INVALID: "Invalid format.";
    readonly OPTION_INVALID: "Not an allowed value.";
    readonly UNKNOWN_FIELD: "Unknown field(s): {{keys}}.";
    readonly INVALID: "Invalid value.";
    readonly ALREADY_EXISTS: "already exists";
    readonly EMPTY_PATCH: "Nothing to update.";
    readonly GSTIN_INVALID: "Must be a 15-character GSTIN in the standard format.";
    readonly PAN_INVALID: "Must be a 10-character PAN in the standard format.";
    readonly IFSC_INVALID: "Must be a valid IFSC (4 letters, a zero, 6 letters or digits).";
    readonly PINCODE_INVALID: "Must be a valid PIN code.";
    readonly PHONE_INVALID: "Must be a valid phone number.";
    readonly STATE_CODE_INVALID: "Must be exactly two digits.";
    readonly DIGITS_ONLY: "Must be digits only.";
    readonly MONEY_FORMAT_INVALID: "Must be a decimal amount with at most 2 decimal places.";
    readonly RATE_FORMAT_INVALID: "Must be a decimal rate with at most 4 decimal places.";
    readonly MONEY_NEGATIVE: "An amount cannot be negative. Use the Dr/Cr side instead.";
    readonly RATE_NEGATIVE: "A rate or quantity cannot be negative.";
    readonly LINE_ONE_SIDE: "A line must have either a debit or a credit, not both and not neither.";
    readonly HSN_LENGTH_INVALID: "Must be 4, 6 or 8 digits for kind \"hsn\".";
    readonly SAC_LENGTH_INVALID: "Must be exactly 6 digits for kind \"sac\".";
    readonly GSTIN_STATE_MISMATCH: "The GSTIN and the state code must match.";
    readonly HSN_REQUIRED_FOR_GOODS: "Required when itemType is \"goods\".";
    readonly HSN_NOT_ALLOWED_FOR_SERVICE: "Not accepted when itemType is \"service\".";
    readonly NATURE_MUST_MATCH_PARENT: "Must equal the parent group's nature (\"{{parentNature}}\").";
    readonly SELF_REFERENCE: "Cannot reference itself.";
    readonly CYCLE: "Would create a cycle back to this group.";
    readonly CHAIN_TOO_DEEP: "Chain depth exceeds {{max}} hops.";
    readonly NOT_ALLOWED: "Not allowed here.";
    readonly MERGE_TARGET_SAME: "Choose a different party.";
    readonly DATE_RANGE_INVALID: "dateFrom must not be after dateTo.";
    readonly NOT_FOUND: "Not found.";
    readonly INACTIVE: "Inactive.";
    readonly ALREADY_LINKED: "Already linked.";
    readonly ALREADY_MERGED: "This party was merged.";
    readonly PERMISSION_REQUIRED: "A permission is required for this.";
    readonly NAME_NO_LETTER: "Name must contain at least one letter.";
    readonly NAME_ONLY_SUFFIXES: "'{{name}}' has no distinguishing name once company suffixes are removed.";
    readonly FILE_COUNT_INVALID: "Send exactly one file.";
    readonly FILE_CONTENT_MISMATCH: "The file's content does not look like a .{{fileType}} file.";
    readonly SELECTION_REQUIRED: "Choose an option.";
    readonly FILE_REQUIRED: "A file is required.";
    readonly FILE_TYPE_UNSUPPORTED: "This file type is not supported.";
    readonly FILE_TOO_LARGE: "The file is larger than {{maxMb}} MB.";
    readonly FILE_EMPTY: "The file is empty.";
};
export declare function renderValidationEn(issue: FieldIssue, onMissing?: (name: string) => void): string;
/** English `fields` (path -> messages) from `fieldIssues`: same paths, same order. */
export declare function fieldsFromIssues(fieldIssues: Record<string, FieldIssue[]>): Record<string, string[]>;
