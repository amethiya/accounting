import { ERROR_CODES, type ErrorCode, type ErrorReason, type ErrorReasonParams } from '@books/shared';

const C = ERROR_CODES;

/**
 * The one place that decides, per reason, the coarse `code`, the HTTP status
 * and the English developer-fallback template (T-0502 D5). Call sites pass
 * only `reason` and `params`; they can no longer drift on status or wording.
 *
 * Typed `satisfies { [R in ErrorReason]: ... }`, so a reason with no entry
 * here fails `typecheck`. English is a fallback for `curl` and logs; the UI
 * translates `reason` (clients: `errors:reason.<REASON>`), never this text.
 *
 * Template syntax (same `{{var}}` as i18next): `[[with||without]]` renders
 * `with` when every `{{var}}` inside it was supplied and `without` (may be
 * empty) otherwise, so a reason with an optional param needs one template.
 * Every `{{var}}` must be a key of that reason's `ErrorReasonParams` entry.
 */
export interface CatalogEntry {
  code: ErrorCode;
  status: number;
  en: string;
}

export const ERROR_CATALOG = {
  // ------------------------------------------------------------ request
  REQUEST_VALIDATION_FAILED: { code: C.VALIDATION_FAILED, status: 400, en: 'Validation failed.' },
  REQUEST_BODY_INVALID_JSON: { code: C.VALIDATION_FAILED, status: 400, en: 'The request body is not valid JSON.' },
  REQUEST_SORT_FIELD_INVALID: {
    code: C.VALIDATION_FAILED,
    status: 400,
    en: '"{{field}}" is not a sortable field. Allowed: {{allowed}}.',
  },
  REQUEST_COMPANY_ID_INVALID: { code: C.VALIDATION_FAILED, status: 400, en: 'X-Company-Id must be a UUID.' },
  REQUEST_RATE_LIMITED: { code: C.RATE_LIMITED, status: 429, en: 'Too many requests. Try again in {{retryAfterSeconds}} seconds.' },

  // ----------------------------------------------------------- internal
  INTERNAL_UNEXPECTED: { code: C.INTERNAL, status: 500, en: 'An unexpected error occurred.' },
  MASTERS_SYSTEM_GROUP_MISSING: {
    code: C.CONFLICT,
    status: 409,
    en: 'Required system ledger group "{{name}}" is missing for this company — has masters been provisioned?',
  },

  // --------------------------------------------------------------- auth
  AUTH_INVALID_CREDENTIALS: { code: C.UNAUTHENTICATED, status: 401, en: 'Invalid email or password.' },
  AUTH_ACCOUNT_LOCKED: {
    code: C.ACCOUNT_LOCKED,
    status: 401,
    en: 'This account is temporarily locked. Try again later.',
  },
  AUTH_MFA_REQUIRED: { code: C.MFA_REQUIRED, status: 401, en: 'An MFA code is required to complete login.' },
  AUTH_MFA_CODE_INVALID: { code: C.UNAUTHENTICATED, status: 401, en: 'Invalid MFA code.' },
  AUTH_MFA_ENROLLMENT_NOT_STARTED: {
    code: C.CONFLICT,
    status: 409,
    en: 'No MFA enrollment is in progress for this account.',
  },
  AUTH_PASSWORD_INCORRECT: { code: C.UNAUTHENTICATED, status: 401, en: 'The password is incorrect.' },
  AUTH_USER_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'User not found.' },
  AUTH_SESSION_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Session not found.' },
  AUTH_REQUIRED: { code: C.UNAUTHENTICATED, status: 401, en: 'Authentication is required.' },
  AUTH_TOKEN_MISSING: {
    code: C.UNAUTHENTICATED,
    status: 401,
    en: 'A Bearer access token is required for this route.',
  },
  AUTH_TOKEN_INVALID: { code: C.UNAUTHENTICATED, status: 401, en: 'The access token is invalid or expired.' },

  // ------------------------------------------------------------ session
  SESSION_NOT_ACTIVE: { code: C.SESSION_REVOKED, status: 401, en: 'This session is no longer active.' },
  SESSION_SUPERSEDED: {
    code: C.SESSION_REVOKED,
    status: 401,
    en: 'This account signed in somewhere else, so this session was ended.',
  },
  SESSION_EXPIRED: { code: C.SESSION_REVOKED, status: 401, en: 'This session has expired.' },
  SESSION_SIGNED_OUT: { code: C.SESSION_REVOKED, status: 401, en: 'This session has been signed out.' },
  SESSION_VERIFY_FAILED: { code: C.SESSION_REVOKED, status: 401, en: 'Could not verify session status.' },

  // ------------------------------------------------------------ tenancy
  TENANCY_SCOPE_REQUIRED: { code: C.COMPANY_REQUIRED, status: 403, en: 'This request has no tenancy scope.' },
  TENANCY_COMPANY_REQUIRED: {
    code: C.COMPANY_REQUIRED,
    status: 403,
    en: 'An active company is required for this route.',
  },
  TENANCY_COMPANY_FORBIDDEN: { code: C.COMPANY_FORBIDDEN, status: 403, en: 'You do not have access to this company.' },
  TENANCY_PATH_COMPANY_MISMATCH: { code: C.COMPANY_FORBIDDEN, status: 403, en: 'You do not have access to this company.' },
  TENANCY_COMPANY_CREATE_FORBIDDEN: {
    code: C.FORBIDDEN,
    status: 403,
    en: 'You do not have permission to create a company.',
  },
  TENANCY_COMPANY_OTHER_PARTNER: {
    code: C.FORBIDDEN,
    status: 403,
    en: 'Cannot create a company under a different partner.',
  },
  TENANCY_PARTNER_CREATE_FORBIDDEN: {
    code: C.FORBIDDEN,
    status: 403,
    en: 'Only a platform administrator may create a partner.',
  },
  TENANCY_PARTNER_EDIT_FORBIDDEN: {
    code: C.FORBIDDEN,
    status: 403,
    en: 'You do not have permission to edit this partner.',
  },
  TENANCY_CA_FIRM_CREATE_FORBIDDEN: {
    code: C.FORBIDDEN,
    status: 403,
    en: 'You do not have permission to create a CA firm.',
  },
  TENANCY_CA_FIRM_OTHER_PARTNER: {
    code: C.FORBIDDEN,
    status: 403,
    en: 'Cannot create a CA firm under a different partner.',
  },
  TENANCY_CA_FIRM_EDIT_FORBIDDEN: {
    code: C.FORBIDDEN,
    status: 403,
    en: 'You do not have permission to edit this CA firm.',
  },
  TENANCY_PARTNER_SLUG_TAKEN: { code: C.CONFLICT, status: 409, en: 'This web address is already used. Choose another one.' },
  TENANCY_PARTNER_STATUS_FORBIDDEN: { code: C.FORBIDDEN, status: 403, en: 'Only platform staff can suspend or reopen a partner.' },
  TENANCY_BULK_CLIENTS_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'Some rows need fixing. Nothing was imported.' },
  TENANCY_PARTNER_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Partner not found.' },
  TENANCY_CA_FIRM_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'CA firm not found.' },
  TENANCY_MEMBERSHIP_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Membership not found.' },
  TENANCY_ENGAGEMENT_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Engagement not found.' },

  // ------------------------------------------- tenancy: practice access (T-0601)
  TENANCY_SCOPE_CONFLICT: {
    code: C.VALIDATION_FAILED,
    status: 400,
    en: 'X-Scope and X-Company-Id cannot be sent together.',
  },
  TENANCY_SCOPE_HEADER_INVALID: {
    code: C.VALIDATION_FAILED,
    status: 400,
    en: 'X-Scope must be "platform", "partner:<id>" or "ca_firm:<id>".',
  },
  TENANCY_SCOPE_FORBIDDEN: { code: C.FORBIDDEN, status: 403, en: 'You do not hold a role in the requested scope.' },
  TENANCY_PATH_SCOPE_MISMATCH: {
    code: C.FORBIDDEN,
    status: 403,
    en: 'The path does not match the scope you are acting in.',
  },
  TENANCY_ACCESS_CLIENT_ONLY: {
    code: C.FORBIDDEN,
    status: 403,
    en: 'Only the client company can view or change who has access to its books.',
  },
  TENANCY_ENGAGEMENT_LINK_FORBIDDEN: {
    code: C.FORBIDDEN,
    status: 403,
    en: 'Only a partner or the platform can link an existing company to a CA firm.',
  },
  TENANCY_CA_FIRM_NO_PARTNER: {
    code: C.CONFLICT,
    status: 409,
    en: 'This CA firm has no partner, so it cannot create client companies.',
  },
  TENANCY_ENGAGEMENT_EXISTS: { code: C.CONFLICT, status: 409, en: 'This CA firm is already engaged on this company.' },
  TENANCY_ENGAGEMENT_REVOKED_BY_CLIENT: {
    code: C.CONFLICT,
    status: 409,
    en: 'The client revoked this engagement. Only the client can restore it.',
  },
  TENANCY_ENGAGEMENT_NOT_ACTIVE: { code: C.CONFLICT, status: 409, en: 'This engagement is not active.' },
  TENANCY_ENGAGEMENT_NOT_REVOKED: { code: C.CONFLICT, status: 409, en: 'This engagement was not revoked by the client.' },
  TENANCY_STAFF_NOT_FIRM_MEMBER: {
    code: C.VALIDATION_FAILED,
    status: 422,
    en: 'Some of the selected users are not members of this CA firm.',
  },
  TENANCY_MANAGING_FIRM_NOT_ENGAGED: {
    code: C.CONFLICT,
    status: 409,
    en: 'The managing CA firm must have an active engagement on this company.',
  },

  // --------------------------------------------------------------- rbac
  RBAC_ROUTE_UNDECLARED: {
    code: C.FORBIDDEN,
    status: 403,
    en: 'This route declares no required permission and is denied by default.',
  },
  RBAC_PERMISSION_UNKNOWN: {
    code: C.FORBIDDEN,
    status: 403,
    en: '"{{permission}}" is not a recognised permission key.',
  },
  RBAC_PERMISSION_MISSING: { code: C.FORBIDDEN, status: 403, en: 'Missing required permission "{{permission}}".' },
  RBAC_ACTOR_REQUIRED: { code: C.FORBIDDEN, status: 403, en: 'An authenticated actor is required to assign roles.' },
  RBAC_AUTHORITY_MISSING: {
    code: C.FORBIDDEN,
    status: 403,
    en: 'You need the "{{key}}" permission in this scope to do that.',
  },
  RBAC_ROLE_EXCEEDS_GRANTOR: {
    code: C.FORBIDDEN,
    status: 403,
    en: 'You cannot manage the "{{role}}" role because it includes permissions you do not hold in this scope.',
  },
  RBAC_LAST_ADMINISTRATOR: {
    code: C.CONFLICT,
    status: 409,
    en: 'This scope must keep at least one user who can manage users.',
  },
  RBAC_VIEW_SCOPE_NOT_HELD: {
    code: C.FORBIDDEN,
    status: 403,
    en: 'You cannot view permissions for a scope you do not hold yourself.',
  },
  RBAC_ROLE_SCOPE_MISMATCH: {
    code: C.FORBIDDEN,
    status: 403,
    en: 'Role "{{role}}" is scoped to "{{roleScope}}" and cannot be assigned at "{{requestedScope}}" scope.',
  },
  RBAC_ROLE_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Role not found.' },
  RBAC_ASSIGNMENT_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Role assignment not found.' },
  RBAC_SYSTEM_ROLE_NOT_EDITABLE: {
    code: C.CONFLICT,
    status: 409,
    en: 'System role "{{role}}" is clonable but not editable.',
  },
  RBAC_ROLE_ALREADY_ASSIGNED: {
    code: C.CONFLICT,
    status: 409,
    en: 'This role is already assigned to the user in this scope.',
  },

  // -------------------------------------------------------------- users
  USERS_MEMBER_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Member not found.' },
  USERS_MANAGED_BY_CLIENT: {
    code: C.FORBIDDEN,
    status: 403,
    en: "This company's users are managed by the company itself.",
  },
  USERS_CANNOT_DEACTIVATE_SELF: { code: C.CONFLICT, status: 409, en: 'You cannot deactivate yourself.' },
  USERS_MEMBER_ALREADY_DEACTIVATED: { code: C.CONFLICT, status: 409, en: 'This member is already deactivated.' },
  USERS_MEMBER_NOT_DEACTIVATED: { code: C.CONFLICT, status: 409, en: 'This member is not deactivated.' },
  USERS_ROLE_NOT_ASSIGNABLE: {
    code: C.VALIDATION_FAILED,
    status: 422,
    en: 'One or more of these roles cannot be assigned here.',
  },
  // T-0703 — invitations. USERS_INVITATION_INVALID is deliberately ONE reason for an unknown,
  // malformed, expired, revoked or already-used token (no oracle for which it was).
  USERS_ALREADY_MEMBER: { code: C.CONFLICT, status: 409, en: 'This person is already a member here.' },
  USERS_INVITATION_PENDING: {
    code: C.CONFLICT,
    status: 409,
    en: 'An invitation to this e-mail address is already pending. You can resend it.',
  },
  USERS_INVITATION_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Invitation not found.' },
  USERS_INVITATION_NOT_PENDING: { code: C.CONFLICT, status: 409, en: 'This invitation is no longer pending.' },
  USERS_INVITATION_SEND_LIMIT: {
    code: C.CONFLICT,
    status: 409,
    en: 'This invitation has been sent the maximum number of times ({{max}}).',
  },
  USERS_INVITATION_INVALID: {
    code: C.VALIDATION_FAILED,
    status: 400,
    en: 'This invitation link is not valid. It may have expired or already been used.',
  },
  USERS_INVITATION_STALE: {
    code: C.CONFLICT,
    status: 409,
    en: 'This invitation can no longer be accepted because the person who sent it no longer has the authority to grant these roles. Ask for a new invitation.',
  },
  USERS_INVITATION_SCOPE_INACTIVE: {
    code: C.CONFLICT,
    status: 409,
    en: 'The company or firm that invited you is not active.',
  },
  USERS_INVITATION_RATE_LIMITED: {
    code: C.RATE_LIMITED,
    status: 429,
    en: 'Too many attempts. Please wait a moment and try again.',
  },

  // ------------------------------------------------------------- parser
  // No params, ever: the URL, status and Zod detail go to the log only (D10).
  PARSER_UNREACHABLE: { code: C.PARSER_UNAVAILABLE, status: 503, en: 'The statement reader could not be reached.' },
  PARSER_BAD_RESPONSE: {
    code: C.PARSER_UNAVAILABLE,
    status: 503,
    en: 'The statement reader returned an unexpected response.',
  },
  PARSER_CONTRACT_MISMATCH: {
    code: C.PARSER_UNAVAILABLE,
    status: 502,
    en: 'The statement reader returned data that did not match the expected format.',
  },

  // ------------------------------------------------- masters: not found
  MASTERS_LEDGER_GROUP_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Ledger group not found.' },
  MASTERS_LEDGER_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Ledger not found.' },
  MASTERS_PARTY_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Party not found.' },
  MASTERS_ITEM_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Item not found.' },
  MASTERS_HSN_CODE_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'HSN/SAC code not found.' },
  MASTERS_TAX_RATE_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Tax rate not found.' },
  MASTERS_BANK_ACCOUNT_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Bank account not found.' },
  MASTERS_EXPENSE_CATEGORY_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Expense category not found.' },

  // -------------------------------------------------- masters: duplicates
  MASTERS_LEDGER_GROUP_NAME_TAKEN: {
    code: C.CONFLICT,
    status: 409,
    en: 'A ledger group with this name already exists.',
  },
  MASTERS_LEDGER_NAME_OR_CODE_TAKEN: {
    code: C.CONFLICT,
    status: 409,
    en: 'A ledger with this name or code already exists.',
  },
  MASTERS_PARTY_NAME_TAKEN: { code: C.CONFLICT, status: 409, en: 'A party with this name already exists.' },
  MASTERS_PARTY_LEDGER_NAME_TAKEN: {
    code: C.CONFLICT,
    status: 409,
    en: 'A ledger with this name already exists — choose a different party name or rename the existing ledger first.',
  },
  MASTERS_ITEM_NAME_OR_CODE_TAKEN: {
    code: C.CONFLICT,
    status: 409,
    en: 'An item with this name or code already exists.',
  },
  MASTERS_BANK_ACCOUNT_TAKEN: {
    code: C.CONFLICT,
    status: 409,
    en: 'A bank account with this account number and IFSC already exists.',
  },
  MASTERS_BANK_ACCOUNT_LEDGER_NAME_TAKEN: {
    code: C.CONFLICT,
    status: 409,
    en: 'A ledger with this name already exists — choose a different display name or rename the existing ledger first.',
  },
  MASTERS_TAX_RATE_NAME_TAKEN: { code: C.CONFLICT, status: 409, en: 'A tax rate with this name already exists.' },
  MASTERS_HSN_CODE_TAKEN: { code: C.CONFLICT, status: 409, en: 'This code already exists in the HSN/SAC library.' },
  MASTERS_EXPENSE_CATEGORY_NAME_TAKEN: {
    code: C.CONFLICT,
    status: 409,
    en: 'An expense category with this name already exists.',
  },
  MASTERS_EXPENSE_CATEGORY_LEDGER_NAME_TAKEN: {
    code: C.CONFLICT,
    status: 409,
    en: 'A ledger with this name already exists — choose a different category name, or pass an existing ledgerId.',
  },

  // ------------------------------------------------ masters: ledger groups
  MASTERS_LEDGER_GROUP_SELF_PARENT: {
    code: C.VALIDATION_FAILED,
    status: 400,
    en: 'A ledger group cannot be its own parent.',
  },
  MASTERS_LEDGER_GROUP_CYCLE: { code: C.VALIDATION_FAILED, status: 400, en: 'This parent chain would form a cycle.' },
  MASTERS_LEDGER_GROUP_NATURE_MISMATCH: {
    code: C.VALIDATION_FAILED,
    status: 400,
    en: "A child group's nature must equal its parent's ({{parentNature}}).",
  },
  MASTERS_LEDGER_GROUP_NATURE_LOCKED: {
    code: C.CONFLICT,
    status: 409,
    en: 'Nature is immutable on a ledger group that has ledgers or child groups.',
  },
  MASTERS_LEDGER_GROUP_SYSTEM_NATURE_LOCKED: {
    code: C.CONFLICT,
    status: 409,
    en: 'The nature of a system ledger group cannot be changed.',
  },
  MASTERS_LEDGER_GROUP_SYSTEM_PARENT_LOCKED: {
    code: C.CONFLICT,
    status: 409,
    en: 'The parent of a system ledger group cannot be changed.',
  },
  MASTERS_LEDGER_GROUP_SYSTEM_DEACTIVATE: {
    code: C.CONFLICT,
    status: 409,
    en: 'A system ledger group cannot be deactivated.',
  },
  MASTERS_LEDGER_GROUP_HAS_ACTIVE_CHILDREN: {
    code: C.CONFLICT,
    status: 409,
    en: 'This ledger group has active child groups or active ledgers.',
  },
  MASTERS_LEDGER_GROUP_PARENT_INACTIVE: { code: C.CONFLICT, status: 409, en: 'The parent ledger group is inactive.' },
  MASTERS_LEDGER_GROUP_CHAIN_TOO_DEEP: {
    code: C.VALIDATION_FAILED,
    status: 400,
    en: 'Parent chain exceeds the maximum depth ({{max}}) and is treated as corrupt.',
  },

  // ------------------------------- masters: ledgers, parties, items, tax ...
  MASTERS_LEDGER_NATURE_MISMATCH: {
    code: C.CONFLICT,
    status: 409,
    en: 'Cannot move a ledger to a group with a different nature.',
  },
  MASTERS_LEDGER_NON_CASH_NOT_EXPENSE: {
    code: C.VALIDATION_FAILED,
    status: 422,
    en: 'Only a ledger under an expense group can be marked as a non-cash expense.',
  },
  MASTERS_LEDGER_GROUP_INACTIVE: { code: C.CONFLICT, status: 409, en: 'The ledger group is inactive.' },
  MASTERS_LEDGER_IS_CONTROL_LEDGER: {
    code: C.CONFLICT,
    status: 409,
    en: 'This ledger is the control ledger of an active party, bank account or expense category.',
  },
  MASTERS_PARTY_GSTIN_STATE_MISMATCH: {
    code: C.VALIDATION_FAILED,
    status: 400,
    en: "The GSTIN's state code prefix must match stateCode.",
  },
  MASTERS_PARTY_CONTROL_LEDGER_INACTIVE: {
    code: C.CONFLICT,
    status: 409,
    en: "The party's control ledger is inactive.",
  },
  MASTERS_PARTY_NO_CONTROL_LEDGER: {
    code: C.CONFLICT,
    status: 409,
    en: 'This party has no control ledger — its opening balance cannot be updated.',
  },
  MASTERS_ITEM_HSN_REQUIRED: { code: C.VALIDATION_FAILED, status: 400, en: 'hsnCode is required for a goods item.' },
  MASTERS_ITEM_HSN_NOT_ALLOWED: {
    code: C.VALIDATION_FAILED,
    status: 400,
    en: 'hsnCode is not accepted for a service item.',
  },
  MASTERS_ITEM_TAX_RATE_INACTIVE: { code: C.CONFLICT, status: 409, en: "The item's tax rate is inactive." },
  MASTERS_HSN_LENGTH_INVALID: { code: C.VALIDATION_FAILED, status: 400, en: 'An HSN code must be 4, 6 or 8 digits.' },
  MASTERS_SAC_LENGTH_INVALID: { code: C.VALIDATION_FAILED, status: 400, en: 'A SAC code must be exactly 6 digits.' },
  MASTERS_HSN_TAX_RATE_INACTIVE: { code: C.CONFLICT, status: 409, en: 'The linked tax rate is inactive.' },
  MASTERS_TAX_RATE_IN_USE: {
    code: C.CONFLICT,
    status: 409,
    en: 'This tax rate is referenced by an active item or HSN/SAC code.',
  },
  MASTERS_BANK_ACCOUNT_CONTROL_LEDGER_INACTIVE: {
    code: C.CONFLICT,
    status: 409,
    en: "The bank account's control ledger is inactive.",
  },
  MASTERS_EXPENSE_CATEGORY_LEDGER_INACTIVE: {
    code: C.CONFLICT,
    status: 409,
    en: "The expense category's ledger is inactive.",
  },

  // --------------------------------------------------- statement: uploads
  STATEMENT_UPLOAD_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Statement upload not found.' },
  STATEMENT_UPLOAD_PROCESSING: {
    code: C.CONFLICT,
    status: 409,
    en: 'This upload is still being processed. Try again in a moment.',
  },
  STATEMENT_UPLOAD_DISCARDED: { code: C.CONFLICT, status: 409, en: 'This upload is already discarded.' },
  STATEMENT_UPLOAD_NOT_FAILED: { code: C.CONFLICT, status: 409, en: 'Only a failed upload can be retried.' },
  STATEMENT_UPLOAD_NOT_AWAITING_MAPPING: {
    code: C.CONFLICT,
    status: 409,
    en: 'This upload is not waiting for a column mapping.',
  },
  STATEMENT_UPLOAD_HAS_ASSIGNED_TXNS: {
    code: C.CONFLICT,
    status: 409,
    en: 'Remove its {{count}} transactions from their parties first.',
  },
  STATEMENT_PASSWORD_PDF_ONLY: {
    code: C.VALIDATION_FAILED,
    status: 400,
    en: 'A password can only be sent with a PDF.',
  },
  STATEMENT_MAPPING_SPREADSHEET_ONLY: {
    code: C.CONFLICT,
    status: 409,
    en: 'Column mapping applies to spreadsheets and CSV files only.',
  },
  STATEMENT_BANK_ACCOUNT_INACTIVE: { code: C.CONFLICT, status: 409, en: 'This bank account is inactive.' },
  STATEMENT_CALLER_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Caller not found.' },
  STATEMENT_UPLOAD_MULTIPART_REQUIRED: {
    code: C.VALIDATION_FAILED,
    status: 400,
    en: 'Send the statement as multipart/form-data with a "file" part.',
  },
  STATEMENT_UPLOAD_FIELDS_AFTER_FILE: {
    code: C.VALIDATION_FAILED,
    status: 400,
    en: 'Send bankAccountId and password before the file.',
  },
  STATEMENT_UPLOAD_FILE_COUNT_INVALID: {
    code: C.VALIDATION_FAILED,
    status: 400,
    en: 'Send exactly one file, in the "file" part.',
  },
  STATEMENT_UPLOAD_MULTIPART_MALFORMED: {
    code: C.VALIDATION_FAILED,
    status: 400,
    en: 'The multipart request was malformed.',
  },
  STATEMENT_UPLOAD_FILE_REQUIRED: { code: C.VALIDATION_FAILED, status: 400, en: 'A statement file is required.' },
  STATEMENT_UPLOAD_FILE_TOO_LARGE: {
    code: C.VALIDATION_FAILED,
    status: 400,
    en: 'The file is larger than {{maxMb}} MB.',
  },
  STATEMENT_UPLOAD_FILE_EMPTY: { code: C.VALIDATION_FAILED, status: 400, en: 'The file is empty.' },
  STATEMENT_UPLOAD_FILE_TYPE_UNSUPPORTED: {
    code: C.VALIDATION_FAILED,
    status: 400,
    en: 'Unsupported file type. Upload a PDF, XLSX, XLS or CSV statement.',
  },
  STATEMENT_UPLOAD_FILE_CONTENT_MISMATCH: {
    code: C.VALIDATION_FAILED,
    status: 400,
    en: "The file's content does not look like a .{{fileType}} file.",
  },
  STATEMENT_UPLOAD_ALREADY_UPLOADED: {
    code: C.CONFLICT,
    status: 409,
    en: 'This statement was already uploaded[[ on {{uploadedOn}}]].',
  },
  STATEMENT_DATE_RANGE_INVALID: {
    code: C.VALIDATION_FAILED,
    status: 400,
    en: 'dateFrom must not be after dateTo.',
  },
  STATEMENT_EXPORT_TOO_MANY_ROWS: {
    code: C.VALIDATION_FAILED,
    status: 422,
    en: 'Too many rows ({{count}}) — narrow the date range.',
  },
  STATEMENT_MASTERS_CREATE_FORBIDDEN: {
    code: C.FORBIDDEN,
    status: 403,
    en: 'Adding a party to Masters needs the {{permission}} permission — ask an administrator, or link an existing party.',
  },

  // --------------------------------------------------- statement: parties
  STATEMENT_PARTY_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Statement party not found.' },
  STATEMENT_TARGET_PARTY_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Target statement party not found.' },
  STATEMENT_MASTERS_PARTY_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Masters party not found.' },
  STATEMENT_PARTY_MERGED: { code: C.CONFLICT, status: 409, en: 'This party was merged into another party.' },
  STATEMENT_PARTY_MERGED_READONLY: {
    code: C.CONFLICT,
    status: 409,
    en: 'This party was merged into another party and can no longer be edited.',
  },
  STATEMENT_PARTY_MERGED_EXPORT: {
    code: C.CONFLICT,
    status: 409,
    en: 'This party was merged into another party. Export the party it was merged into.',
  },
  STATEMENT_PARTY_MERGE_SELF: { code: C.VALIDATION_FAILED, status: 400, en: 'A party cannot be merged into itself.' },
  STATEMENT_PARTY_ALREADY_MERGED: {
    code: C.CONFLICT,
    status: 409,
    en: 'A party that was already merged cannot be merged again.',
  },
  STATEMENT_PARTY_MERGE_LINK_CONFLICT: {
    code: C.CONFLICT,
    status: 409,
    en: 'These two parties are linked to different Masters parties, so they cannot be merged.',
  },
  STATEMENT_PARTY_NAME_TAKEN: {
    code: C.CONFLICT,
    status: 409,
    en: 'A party with this name already exists[[: {{existingName}}]].',
  },
  STATEMENT_PARTY_NAME_NO_LETTER: {
    code: C.VALIDATION_FAILED,
    status: 400,
    en: 'Name must contain at least one letter.',
  },
  STATEMENT_PARTY_NAME_ONLY_SUFFIXES: {
    code: C.VALIDATION_FAILED,
    status: 400,
    en: "'{{name}}' has no distinguishing name once company suffixes are removed — add the party's actual name.",
  },
  STATEMENT_PARTY_ALREADY_LINKED: { code: C.CONFLICT, status: 409, en: 'This party is already linked to a {{kind}}. Unlink it first.' },
  STATEMENT_PARTY_LINK_CHOICE_NOT_ALLOWED: {
    code: C.VALIDATION_FAILED,
    status: 400,
    en: 'This party is already linked to {{mastersPartyName}} in Masters.',
  },
  STATEMENT_MASTERS_PARTY_ALREADY_LINKED: {
    code: C.CONFLICT,
    status: 409,
    en: '[[{{mastersPartyName}}||That Masters party]] is already linked to another statement party.',
  },
  STATEMENT_MASTERS_PARTY_LINKED_ELSEWHERE: {
    code: C.CONFLICT,
    status: 409,
    en: '{{mastersPartyName}} is already linked to statement party {{statementPartyName}} — merge the two statement parties instead.',
  },
  STATEMENT_MASTERS_PARTY_INACTIVE: {
    code: C.CONFLICT,
    status: 409,
    en: '{{mastersPartyName}} is inactive in Masters — reactivate it there or link a different party.',
  },
  STATEMENT_MASTERS_PARTY_REQUIRED: {
    code: C.VALIDATION_FAILED,
    status: 400,
    en: 'Choose an existing Masters party or add this one to Masters.',
  },
  STATEMENT_MASTERS_NAME_EXISTS: {
    code: C.CONFLICT,
    status: 409,
    en: '{{name}} already exists in Masters — link to it instead.',
  },
  STATEMENT_MASTERS_NAME_CONFLICT: {
    code: C.CONFLICT,
    status: 409,
    en: "A Masters party or ledger named '{{name}}' already exists — rename this statement party, or link to an existing Masters party.",
  },

  // ------------------------------------------------ statement: transactions
  STATEMENT_TXN_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Transaction not found.' },
  STATEMENT_TXN_IS_DUPLICATE: {
    code: C.CONFLICT,
    status: 409,
    en: 'This transaction is flagged as a duplicate. Clear the flag first.',
  },
  STATEMENT_TXN_NOT_DUPLICATE: {
    code: C.CONFLICT,
    status: 409,
    en: 'This transaction is not flagged as a duplicate.',
  },
  STATEMENT_TXNS_DUPLICATE_SELECTED: {
    code: C.VALIDATION_FAILED,
    status: 400,
    en: 'Duplicate rows cannot be selected for assignment.',
  },
  STATEMENT_TXNS_CHANGED_ASSIGN: {
    code: C.CONFLICT,
    status: 409,
    en: 'Some transactions changed while assigning. Refresh and try again.',
  },
  STATEMENT_TXNS_CHANGED_UNASSIGN: {
    code: C.CONFLICT,
    status: 409,
    en: 'Some transactions changed while unassigning. Refresh and try again.',
  },
  STATEMENT_TXNS_ALREADY_ASSIGNED: {
    code: C.CONFLICT,
    status: 409,
    en: '{{count}} of the selected transactions are already assigned or are duplicates; refresh and try again.',
  },
  STATEMENT_TXNS_NOT_ASSIGNED_TO_PARTY: {
    code: C.CONFLICT,
    status: 409,
    en: '{{count}} of the selected transactions are not assigned to this party; refresh and try again.',
  },
  STATEMENT_TXNS_MISSING: {
    code: C.NOT_FOUND,
    status: 404,
    en: '{{count}} of the selected transactions no longer exist.',
  },
  STATEMENT_SELECTION_CHANGED: {
    code: C.CONFLICT,
    status: 409,
    en: 'The matching transactions changed[[ ({{changed}})||]]. Refresh and try again.',
  },
  STATEMENT_SELECTION_CHANGED_OVER_CAP: {
    code: C.CONFLICT,
    status: 409,
    en: 'The matching transactions changed (expected {{expected}}, found more than {{max}}). Refresh and try again.',
  },

  // ---------------------------------------------------------- accounting (T-0801)
  ACCOUNTING_UNBALANCED: {
    code: C.UNBALANCED_VOUCHER,
    status: 422,
    en: 'The voucher does not balance: debits {{totalDebit}}, credits {{totalCredit}}.',
  },
  ACCOUNTING_LINES_TOO_FEW: {
    code: C.VALIDATION_FAILED,
    status: 422,
    en: 'A voucher needs at least {{min}} lines.',
  },
  ACCOUNTING_LINES_TOO_MANY: {
    code: C.VALIDATION_FAILED,
    status: 422,
    en: 'A voucher can have at most {{max}} lines.',
  },
  ACCOUNTING_LINE_SIDE_INVALID: {
    code: C.VALIDATION_FAILED,
    status: 422,
    en: 'Each line must have either a debit or a credit, not both and not neither.',
  },
  ACCOUNTING_LEDGER_NOT_FOUND: {
    code: C.VALIDATION_FAILED,
    status: 422,
    en: 'A ledger on this voucher does not exist in this company.',
  },
  ACCOUNTING_LEDGER_INACTIVE: {
    code: C.VALIDATION_FAILED,
    status: 422,
    en: 'A ledger on this voucher (or its group) is inactive.',
  },
  ACCOUNTING_TYPE_RULE_VIOLATED: {
    code: C.VALIDATION_FAILED,
    status: 422,
    en: 'This {{type}} voucher breaks its type rule ({{rule}}).',
  },
  ACCOUNTING_TYPE_NOT_MANUAL: {
    code: C.VALIDATION_FAILED,
    status: 422,
    en: 'A {{type}} voucher can only be created by its own module, not entered manually.',
  },
  ACCOUNTING_PERIOD_LOCKED: {
    code: C.PERIOD_LOCKED,
    status: 409,
    en: 'The books are locked through {{lockedThrough}}.',
  },
  ACCOUNTING_BEFORE_BOOKS_START: {
    code: C.VALIDATION_FAILED,
    status: 422,
    en: 'The date is before the books start date ({{booksStartDate}}).',
  },
  ACCOUNTING_DATE_TOO_FAR_AHEAD: {
    code: C.VALIDATION_FAILED,
    status: 422,
    en: 'The date is too far in the future (latest allowed: {{maxDate}}).',
  },
  ACCOUNTING_FY_CLOSED: {
    code: C.CONFLICT,
    status: 409,
    en: 'Financial year {{label}} is closed.',
  },
  ACCOUNTING_FY_CHANGE_ON_EDIT: {
    code: C.VALIDATION_FAILED,
    status: 422,
    en: 'An edit cannot move a voucher into another financial year.',
  },
  ACCOUNTING_VOUCHER_NOT_FOUND: {
    code: C.NOT_FOUND,
    status: 404,
    en: 'Voucher not found.',
  },
  ACCOUNTING_VOUCHER_STATE_INVALID: {
    code: C.CONFLICT,
    status: 409,
    en: 'A {{status}} voucher cannot be {{action}}.',
  },
  ACCOUNTING_VERSION_CONFLICT: {
    code: C.CONFLICT,
    status: 409,
    en: 'The voucher was changed by someone else (expected version {{expected}}, current {{current}}). Refresh and try again.',
  },
  ACCOUNTING_VOUCHER_OWNED_BY_SOURCE: {
    code: C.CONFLICT,
    status: 409,
    en: 'This voucher belongs to the {{module}} module and can only be changed there.',
  },
  ACCOUNTING_SOURCE_ALREADY_POSTED: {
    code: C.CONFLICT,
    status: 409,
    en: 'A voucher for this source document is already posted.',
  },
  ACCOUNTING_ALREADY_REVERSED: {
    code: C.CONFLICT,
    status: 409,
    en: 'This voucher has already been reversed.',
  },
  ACCOUNTING_IDEMPOTENCY_MISMATCH: {
    code: C.CONFLICT,
    status: 409,
    en: 'This idempotency key was already used with different content.',
  },
  ACCOUNTING_BOOKS_START_LOCKED: {
    code: C.CONFLICT,
    status: 409,
    en: 'The books start date cannot change once a voucher has been posted.',
  },
  ACCOUNTING_LOCK_IN_FUTURE: {
    code: C.VALIDATION_FAILED,
    status: 422,
    en: 'The lock date cannot be in the future.',
  },
  ACCOUNTING_LOCK_CHANGED: {
    code: C.CONFLICT,
    status: 409,
    en: 'The period lock was changed by someone else[[ (now {{current}})]]. Refresh and try again.',
  },
  ACCOUNTING_IMMUTABLE: {
    code: C.CONFLICT,
    status: 409,
    en: 'This accounting record cannot be changed.',
  },
  // ---------------------------------------------------------- accounting (T-0802)
  ACCOUNTING_VOUCHER_REVERSED: {
    code: C.CONFLICT,
    status: 409,
    en: 'This voucher has been reversed, so it can no longer be edited or voided.',
  },
  ACCOUNTING_RANGE_SPANS_FY: {
    code: C.VALIDATION_FAILED,
    status: 400,
    en: 'This report must stay inside one financial year ({{fyLabel}}).',
  },
  ACCOUNTING_RANGE_TOO_LONG: {
    code: C.VALIDATION_FAILED,
    status: 400,
    en: 'The date range is too long (at most {{maxDays}} days).',
  },
  ACCOUNTING_RANGE_INVALID: {
    code: C.VALIDATION_FAILED,
    status: 400,
    en: 'The date range is not valid.',
  },
  ACCOUNTING_IDEMPOTENCY_KEY_REQUIRED: {
    code: C.VALIDATION_FAILED,
    status: 400,
    en: 'This request needs an Idempotency-Key header (8 to 100 characters).',
  },

  // ------------------------------------------------- company profile (T-0704)
  COMPANY_PROFILE_GSTIN_STATE_MISMATCH: {
    code: C.VALIDATION_FAILED,
    status: 422,
    en: "The GSTIN's state code prefix must match the state.",
  },
  COMPANY_PROFILE_GSTIN_PAN_MISMATCH: {
    code: C.VALIDATION_FAILED,
    status: 422,
    en: 'The PAN inside the GSTIN does not match the PAN.',
  },
  COMPANY_LOGO_TYPE_UNSUPPORTED: {
    code: C.VALIDATION_FAILED,
    status: 415,
    en: 'The logo must be a PNG, JPEG or WebP image.',
  },
  COMPANY_LOGO_TOO_LARGE: {
    code: C.VALIDATION_FAILED,
    status: 413,
    en: 'The logo is larger than {{maxBytes}} bytes.',
  },
  COMPANY_LOGO_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'This company has no logo.' },
  ACCOUNTING_FY_START_LOCKED: {
    code: C.CONFLICT,
    status: 409,
    en: 'The financial year start month cannot change once a financial year exists.',
  },
  // ------------------------------------------------- statement posting (T-0803)
  STATEMENT_POST_TOO_MANY: {
    code: C.VALIDATION_FAILED,
    status: 400,
    en: 'A request can post or unpost at most {{max}} transactions. Narrow the selection.',
  },
  STATEMENT_POST_NOTHING_ELIGIBLE: {
    code: C.CONFLICT,
    status: 409,
    en: 'None of the selected transactions can be posted.',
  },
  STATEMENT_POST_NOT_CONFIRMED: {
    code: C.VALIDATION_FAILED,
    status: 400,
    en: 'Posting needs explicit confirmation.',
  },
  STATEMENT_TXN_POSTED: {
    code: C.CONFLICT,
    status: 409,
    en: 'This transaction is posted to the books. Unpost it first.',
  },
  STATEMENT_UPLOAD_HAS_POSTED: {
    code: C.CONFLICT,
    status: 409,
    en: '{{count}} of its transactions are posted to the books. Unpost them first.',
  },
  STATEMENT_PARTY_HAS_POSTED: {
    code: C.CONFLICT,
    status: 409,
    en: '{{count}} of this party\'s transactions are posted to the books. Unpost them first.',
  },
  // Wraps an engine reason: the response takes the wrapped reason's code and status (AppError options).
  STATEMENT_POST_ROW_FAILED: {
    code: C.CONFLICT,
    status: 409,
    en: 'Transaction {{txnId}} could not be posted ({{reason}}). Nothing was posted.',
  },
  // ------------------------------------------------------------- T-0804
  STATEMENT_SETTLE_LEDGER_NOT_ALLOWED: {
    code: C.VALIDATION_FAILED,
    status: 422,
    en: "This ledger can't be used to settle a statement party (reason: {{why}}).",
  },
  // ------------------------------------------------------------- T-0902
  NUMBERING_SERIES_KEY_UNKNOWN: { code: C.VALIDATION_FAILED, status: 400, en: 'There is no number series called {{seriesKey}}.' },
  NUMBERING_SERIES_IN_USE: {
    code: C.CONFLICT,
    status: 409,
    en: 'This series has already issued numbers this year (last: {{lastNumber}}). Change the template to apply from the next financial year.',
  },
  NUMBERING_PREFIX_TAKEN: { code: C.CONFLICT, status: 409, en: 'Another number series already uses this prefix. Choose a different one.' },
  NUMBERING_NUMBER_TOO_LONG: {
    code: C.VALIDATION_FAILED,
    status: 400,
    en: 'Document numbers in this series could reach {{length}} characters. The limit is {{max}}.',
  },
  NUMBERING_FY_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Financial year not found.' },
  NUMBERING_FY_CLOSED: { code: C.CONFLICT, status: 409, en: 'Financial year {{label}} is closed.' },
  // ------------------------------------------------------------- T-0901
  SETTINGS_VERSION_CONFLICT: {
    code: C.CONFLICT,
    status: 409,
    en: 'The settings were changed by someone else (now version {{current}}). Refresh and try again.',
  },
  SETTINGS_ROUND_OFF_LEDGER_REQUIRED: {
    code: C.VALIDATION_FAILED,
    status: 400,
    en: 'Choose the ledger that round-off amounts post to, or switch rounding off.',
  },
  SETTINGS_ROUND_OFF_LEDGER_INVALID: {
    code: C.VALIDATION_FAILED,
    status: 400,
    en: 'This ledger cannot be used for round-off. It must be an active ledger that is not a party or tax ledger.',
  },
  SETTINGS_BANK_ACCOUNT_INVALID: {
    code: C.VALIDATION_FAILED,
    status: 400,
    en: 'This bank account is not available. Choose an active bank account of this company.',
  },
  SETTINGS_DOCUMENT_TYPE_UNKNOWN: { code: C.VALIDATION_FAILED, status: 400, en: 'There is no document type called {{documentType}}.' },
  SETTINGS_DOCUMENT_TYPE_NOT_REVIEWABLE: {
    code: C.VALIDATION_FAILED,
    status: 400,
    en: 'The document type {{documentType}} cannot have its own review policy.',
  },
  SETTINGS_FEATURE_UNKNOWN: { code: C.VALIDATION_FAILED, status: 400, en: 'There is no feature called {{feature}}.' },
  SETTINGS_FEATURE_UNAVAILABLE: { code: C.VALIDATION_FAILED, status: 400, en: 'The feature {{feature}} is not available yet.' },
  // ------------------------------------------------------------- T-1001
  REVIEW_TYPE_UNKNOWN: { code: C.VALIDATION_FAILED, status: 400, en: 'There is no document type called {{documentType}}.' },
  REVIEW_TYPE_NOT_REVIEWABLE: { code: C.VALIDATION_FAILED, status: 400, en: 'The document type {{documentType}} cannot be submitted for review.' },
  REVIEW_ITEM_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Review item not found.' },
  REVIEW_DOCUMENT_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Document not found.' },
  REVIEW_VERSION_CONFLICT: {
    code: C.CONFLICT,
    status: 409,
    en: 'This item changed since you opened it (now version {{current}}, you had {{expected}}). Refresh and review it again.',
  },
  REVIEW_DOCUMENT_VERSION_CONFLICT: {
    code: C.CONFLICT,
    status: 409,
    en: 'The document changed since you last saw it (now version {{current}}, you had {{expected}}). Refresh and try again.',
  },
  REVIEW_STATE_INVALID: { code: C.CONFLICT, status: 409, en: 'This cannot be done while the item is {{state}} (action: {{action}}).' },
  REVIEW_NOT_CONFIRMED: { code: C.VALIDATION_FAILED, status: 400, en: 'Confirm the approval to continue.' },
  REVIEW_COMMENT_REQUIRED: { code: C.VALIDATION_FAILED, status: 400, en: 'Add a comment explaining what to fix.' },
  REVIEW_SELF_APPROVAL_FORBIDDEN: { code: C.FORBIDDEN, status: 403, en: 'You cannot review a document you submitted.' },
  REVIEW_NOT_REVIEWER: { code: C.FORBIDDEN, status: 403, en: 'You are not a reviewer of this item (routed: {{route}}).' },
  REVIEW_WITHDRAW_NOT_SUBMITTER: { code: C.FORBIDDEN, status: 403, en: 'Only the person who submitted this can withdraw it.' },
  REVIEW_WITHDRAW_REVIEW_STARTED: { code: C.CONFLICT, status: 409, en: 'A reviewer has already started on this, so it can no longer be withdrawn.' },
  // Wrap an engine reason: the response takes the wrapped reason's code and status (AppError options); params carry `reason` plus the wrapped params.
  REVIEW_SUBMIT_BLOCKED: { code: C.CONFLICT, status: 409, en: 'This cannot be submitted yet ({{reason}}).' },
  REVIEW_APPROVAL_BLOCKED: { code: C.CONFLICT, status: 409, en: 'This cannot be approved ({{reason}}). Nothing was posted.' },
  REVIEW_DOCUMENT_LOCKED: { code: C.CONFLICT, status: 409, en: 'This document is under review ({{state}}) and cannot be changed.' },
  REVIEW_DOCUMENT_FINAL: { code: C.CONFLICT, status: 409, en: 'This document is {{state}} and cannot be changed through review.' },
  REVIEW_SUBMISSION_REQUIRED: {
    code: C.FORBIDDEN,
    status: 403,
    en: 'This company reviews entries before they post ({{policy}} review). Submit it for review instead of posting.',
  },
  REVIEW_PRACTICE_CONTROLLED: {
    code: C.FORBIDDEN,
    status: 403,
    en: 'This is controlled by your accounting firm while it reviews your books.',
  },
  REVIEW_USE_REVIEW_ACTION: { code: C.CONFLICT, status: 409, en: 'This document is in review. Use the review actions to approve or discard it.' },
  REVIEW_ADMISSION_NOT_ALLOWED: { code: C.FORBIDDEN, status: 403, en: 'Only the company and its accounting firm can use the review pipeline.' },
  REVIEW_COMMENT_INTERNAL_NOT_ALLOWED: { code: C.FORBIDDEN, status: 403, en: 'Internal notes are only for the accounting firm.' },
  REVIEW_COMMENT_PARENT_INVALID: { code: C.VALIDATION_FAILED, status: 400, en: 'You can only reply to a comment on this item, and not to a reply.' },
  // ------------------------------------------------------------- T-1004
  REVIEW_BULK_SELECTION_CHANGED: {
    code: C.CONFLICT,
    status: 409,
    en: 'The selection changed since you confirmed it ({{changed}}). Nothing was approved. Review the list again.',
  },
  REVIEW_BULK_TOO_MANY: { code: C.VALIDATION_FAILED, status: 400, en: 'Approve at most {{max}} documents at a time.' },
  REVIEW_BULK_HAS_WARNINGS: { code: C.CONFLICT, status: 409, en: 'Skipped: this document has warnings ({{codes}}). Review and approve it on its own.' },
  REVIEW_IDEMPOTENCY_MISMATCH: { code: C.CONFLICT, status: 409, en: 'This request key was already used for a different request.' },
  REVIEW_IDEMPOTENCY_KEY_REQUIRED: { code: C.VALIDATION_FAILED, status: 400, en: 'An Idempotency-Key header is required for this request.' },
  // ------------------------------------------------------------- T-1101
  REVIEW_CURSOR_INVALID: { code: C.VALIDATION_FAILED, status: 400, en: 'This page link is not valid for the current filters. Reload the list.' },
  REVIEW_FIRM_SETTINGS_VERSION_CONFLICT: {
    code: C.CONFLICT,
    status: 409,
    en: 'These settings changed since you opened them (now version {{current}}). Refresh and try again.',
  },
  // ---------------------------------------------------------------- M20
  APPROVAL_LEVEL_ROLE_REQUIRED: { code: C.FORBIDDEN, status: 403, en: 'Approval {{level}} of {{total}} must come from: {{role}}.' },
  APPROVAL_ALREADY_GIVEN: { code: C.FORBIDDEN, status: 403, en: 'You already approved this document. The next approval must come from someone else.' },
  APPROVAL_RULE_REQUIRES_REVIEW: { code: C.CONFLICT, status: 409, en: 'The approval rule "{{rule}}" applies to this document. Submit it for approval instead of posting it.' },
  APPROVAL_RULE_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'This approval rule no longer exists.' },
  APPROVAL_RULE_VERSION_CONFLICT: { code: C.CONFLICT, status: 409, en: 'This rule changed since you opened it (now version {{current}}). Refresh and try again.' },
  APPROVAL_RULE_BAND_INVALID: { code: C.VALIDATION_FAILED, status: 400, en: 'The upper amount must be greater than the lower amount.' },
  APPROVAL_RULE_TYPE_INVALID: { code: C.VALIDATION_FAILED, status: 400, en: 'This document type cannot have an approval rule.' },
  APPROVAL_RULE_ROLE_INVALID: { code: C.VALIDATION_FAILED, status: 400, en: 'The role at level {{level}} cannot approve these documents.' },
  // ---------------------------------------------------------------- M21
  MASTERS_COST_CENTRE_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'This cost centre no longer exists.' },
  MASTERS_COST_CENTRE_NAME_TAKEN: { code: C.CONFLICT, status: 409, en: 'A cost centre with this name or code already exists.' },
  ACCOUNTING_COST_CENTRE_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'A cost centre on this entry does not exist or is inactive.' },
  BUDGET_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'This budget no longer exists.' },
  BUDGET_NAME_TAKEN: { code: C.CONFLICT, status: 409, en: 'A budget with this name already exists for this year.' },
  BUDGET_VERSION_CONFLICT: { code: C.CONFLICT, status: 409, en: 'This budget changed since you opened it (now version {{current}}). Refresh and try again.' },
  BUDGET_YEAR_INVALID: { code: C.VALIDATION_FAILED, status: 400, en: "The budget must start on the first day of the company's financial year ({{month}})." },
  BUDGET_LEDGER_INVALID: { code: C.VALIDATION_FAILED, status: 400, en: 'A budget can only hold active income and expense ledgers, each once.' },
  BUDGET_RANGE_INVALID: { code: C.VALIDATION_FAILED, status: 400, en: "The months must be inside the budget's year, first before last." },
  // ------------------------------------------------------------- T-1201
  INVENTORY_DISABLED: { code: C.CONFLICT, status: 409, en: 'Inventory is turned off for this company.' },
  INVENTORY_MULTI_GODOWN_DISABLED: { code: C.CONFLICT, status: 409, en: 'Multiple godowns are turned off for this company.' },
  INVENTORY_ITEM_NOT_STOCKABLE: { code: C.VALIDATION_FAILED, status: 422, en: '[["{{item}}"||This item]] is not an active goods item, so it cannot hold stock.' },
  INVENTORY_GODOWN_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Godown not found.' },
  INVENTORY_GODOWN_INACTIVE: { code: C.VALIDATION_FAILED, status: 422, en: '[[The godown "{{godown}}"||This godown]] is inactive.' },
  INVENTORY_GODOWN_DEFAULT_LOCKED: { code: C.CONFLICT, status: 409, en: 'The default godown cannot be deactivated. Make another godown the default first.' },
  INVENTORY_GODOWN_HAS_STOCK: { code: C.CONFLICT, status: 409, en: 'This godown still holds stock. Move it out before deactivating.' },
  INVENTORY_GODOWN_NAME_OR_CODE_TAKEN: { code: C.CONFLICT, status: 409, en: 'A godown with this name or code already exists.' },
  INVENTORY_ITEM_HAS_MOVEMENTS: { code: C.CONFLICT, status: 409, en: 'This item has stock movements, so it cannot become a service.' },
  INVENTORY_ITEM_HAS_STOCK: { code: C.CONFLICT, status: 409, en: 'This item still has stock on hand. Bring it to zero before deactivating.' },
  INVENTORY_VALUE_FIELD_FORBIDDEN: { code: C.FORBIDDEN, status: 403, en: 'You are not allowed to set cost or value fields.' },
  INVENTORY_SAME_GODOWN: { code: C.VALIDATION_FAILED, status: 422, en: 'A transfer needs two different godowns.' },
  INVENTORY_DOCUMENT_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Stock document not found.' },
  INVENTORY_DOCUMENT_STATE_INVALID: { code: C.CONFLICT, status: 409, en: 'This stock document is {{status}}, so it cannot be {{action}}.' },
  INVENTORY_VERSION_CONFLICT: { code: C.CONFLICT, status: 409, en: 'This stock document changed since you opened it (now version {{current}}). Refresh and try again.' },
  INVENTORY_METHOD_LOCKED: { code: C.CONFLICT, status: 409, en: 'The valuation method for this year cannot be changed ({{reason}}).' },
  INVENTORY_LINE_DUPLICATE: { code: C.VALIDATION_FAILED, status: 422, en: 'The same item appears on more than one line.' },
  // ------------------------------------------------------------ sales (T-1301)
  SALES_DOCUMENT_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Sales document not found.' },
  SALES_DOCUMENT_STATE_INVALID: { code: C.CONFLICT, status: 409, en: 'This sales document is {{status}}, so it cannot be {{action}}.' },
  SALES_VERSION_CONFLICT: { code: C.CONFLICT, status: 409, en: 'This sales document changed since you opened it (now version {{current}}). Refresh and try again.' },
  SALES_IDEMPOTENCY_MISMATCH: { code: C.CONFLICT, status: 409, en: 'This idempotency key was already used with different content.' },
  SALES_FEATURE_DISABLED: { code: C.CONFLICT, status: 409, en: 'The "{{feature}}" feature is turned off for this company.' },
  SALES_CUSTOMER_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The customer is missing, inactive or not a customer.' },
  SALES_ITEM_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The item on line {{lineNo}} is missing or inactive.' },
  SALES_TAX_RATE_REQUIRED: { code: C.VALIDATION_FAILED, status: 422, en: 'Line {{lineNo}} needs a GST rate.' },
  SALES_TAX_RATE_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The GST rate on line {{lineNo}} is missing or inactive.' },
  SALES_HSN_REQUIRED: { code: C.VALIDATION_FAILED, status: 422, en: 'Line {{lineNo}} is a goods item and needs an HSN code.' },
  SALES_DISCOUNT_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The discount on line {{lineNo}} is not valid.' },
  SALES_GODOWN_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The godown on line {{lineNo}} is missing or inactive.' },
  SALES_PLACE_OF_SUPPLY_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: '"{{code}}" is not a valid place of supply.' },
  SALES_LEDGER_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The sales ledger must be an active income ledger.' },
  SALES_TOTAL_ZERO: { code: C.VALIDATION_FAILED, status: 422, en: 'The document total cannot be zero.' },
  SALES_COMPANY_GSTIN_REQUIRED: { code: C.CONFLICT, status: 409, en: 'Add the company GSTIN in company settings before issuing a tax document.' },
  SALES_COMPANY_STATE_REQUIRED: { code: C.CONFLICT, status: 409, en: 'Set the company state in company settings before creating a sales document.' },
  SALES_ROUND_OFF_LEDGER_MISSING: { code: C.CONFLICT, status: 409, en: 'The round-off ledger is not set up for this company.' },
  SALES_CONVERSION_SOURCE_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The source document {{documentId}} cannot be converted.' },
  SALES_CONVERSION_TARGET_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'A {{from}} cannot be converted into a {{to}}.' },
  SALES_CONVERSION_EXCEEDS_REMAINING: { code: C.VALIDATION_FAILED, status: 422, en: 'Line {{lineNo}} exceeds the remaining quantity ({{remaining}}).' },
  SALES_CONVERSION_LINE_MISMATCH: { code: C.VALIDATION_FAILED, status: 422, en: 'Line {{lineNo}} does not match its source line.' },
  SALES_DOCUMENT_HAS_DEPENDENTS: { code: C.CONFLICT, status: 409, en: 'This document has {{count}} dependent {{documentType}} document(s), so it cannot be changed.' },
  SALES_CREDIT_NOTE_INVOICE_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The original invoice is missing, not posted or belongs to another customer.' },
  SALES_CREDIT_NOTE_EXCEEDS_INVOICE: { code: C.VALIDATION_FAILED, status: 422, en: 'Line {{lineNo}} exceeds what is left to credit on the invoice ({{remaining}}).' },
  SALES_CREDIT_NOTE_LINE_MISMATCH: { code: C.VALIDATION_FAILED, status: 422, en: 'Line {{lineNo}} does not match an invoice line.' },
  SALES_CREDIT_NOTE_DATE_BEFORE_INVOICE: { code: C.VALIDATION_FAILED, status: 422, en: 'The credit note date cannot be before the invoice date.' },
  SALES_CREDIT_NOTE_REASON_REQUIRED: { code: C.VALIDATION_FAILED, status: 422, en: 'Give a reason for the credit note before submitting or posting it.' },
  SALES_QUOTATION_OUTCOME_INVALID: { code: C.CONFLICT, status: 409, en: 'The outcome of this quotation cannot be changed now.' },
  SALES_PARTY_HAS_DOCUMENTS: { code: C.CONFLICT, status: 409, en: 'This party has sales documents, so it cannot become a supplier only.' },
  SALES_RECURRING_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Recurring invoice not found.' },
  SALES_RECURRING_STATE_INVALID: { code: C.CONFLICT, status: 409, en: 'This recurring invoice is {{status}}, so it cannot be {{action}}.' },
  SALES_RECURRING_SCHEDULE_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The recurring schedule is not valid.' },
  SALES_RECURRING_TEMPLATE_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The invoice template is not valid ({{reason}}).' },
  // SALES_SHARE_INVALID is one reason for an unknown, expired or switched-off link (no oracle for which it was).
  SALES_SHARE_NOT_SHAREABLE: { code: C.CONFLICT, status: 409, en: 'Only a numbered invoice that is not cancelled can be shared.' },
  SALES_SHARE_INVALID: { code: C.NOT_FOUND, status: 404, en: 'This invoice link does not work any more. Ask the sender for a new one.' },
  SALES_SHARE_RATE_LIMITED: { code: C.RATE_LIMITED, status: 429, en: 'Too many attempts. Please wait a moment and try again.' },
  SALES_PDF_UNAVAILABLE: { code: C.PARSER_UNAVAILABLE, status: 503, en: 'The PDF could not be produced right now. If the PDF browser is not installed, run: pnpm --filter @books/backend exec playwright install chromium' },
  PURCHASE_DOCUMENT_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Purchase document not found.' },
  PURCHASE_DOCUMENT_STATE_INVALID: { code: C.CONFLICT, status: 409, en: 'This purchase document is {{status}}, so it cannot be {{action}}.' },
  PURCHASE_VERSION_CONFLICT: { code: C.CONFLICT, status: 409, en: 'This purchase document changed since you opened it (now version {{current}}). Refresh and try again.' },
  PURCHASE_IDEMPOTENCY_MISMATCH: { code: C.CONFLICT, status: 409, en: 'This idempotency key was already used with different content.' },
  PURCHASE_FEATURE_DISABLED: { code: C.CONFLICT, status: 409, en: 'The "{{feature}}" feature is turned off for this company.' },
  PURCHASE_SUPPLIER_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The supplier is missing, inactive or not a supplier.' },
  PURCHASE_ITEM_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The item on line {{lineNo}} is missing or inactive.' },
  PURCHASE_TAX_RATE_REQUIRED: { code: C.VALIDATION_FAILED, status: 422, en: 'Line {{lineNo}} needs a GST rate.' },
  PURCHASE_TAX_RATE_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The GST rate on line {{lineNo}} is missing or inactive.' },
  PURCHASE_HSN_REQUIRED: { code: C.VALIDATION_FAILED, status: 422, en: 'Line {{lineNo}} is a goods item and needs an HSN code.' },
  PURCHASE_DISCOUNT_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The discount on line {{lineNo}} is not valid.' },
  PURCHASE_GODOWN_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The godown on line {{lineNo}} is missing or inactive.' },
  PURCHASE_PLACE_OF_SUPPLY_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: '"{{code}}" is not a valid place of supply.' },
  PURCHASE_LEDGER_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The purchase ledger must be an active expense or fixed asset ledger.' },
  PURCHASE_TOTAL_ZERO: { code: C.VALIDATION_FAILED, status: 422, en: 'The document total cannot be zero.' },
  PURCHASE_SUPPLIER_BILL_NUMBER_REQUIRED: { code: C.VALIDATION_FAILED, status: 422, en: 'Enter the supplier bill number before submitting or posting.' },
  PURCHASE_SUPPLIER_BILL_DATE_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The supplier bill date cannot be after the bill date.' },
  PURCHASE_SUPPLIER_BILL_DUPLICATE: { code: C.CONFLICT, status: 409, en: 'Bill {{supplierBillNumber}} from this supplier is already recorded as {{number}}.' },
  PURCHASE_RCM_REQUIRES_GSTIN: { code: C.CONFLICT, status: 409, en: 'Line {{lineNo}} is reverse charge, which needs a company GSTIN.' },
  PURCHASE_ROUND_OFF_LEDGER_MISSING: { code: C.CONFLICT, status: 409, en: 'The round-off ledger is not set up for this company.' },
  PURCHASE_COMPANY_STATE_REQUIRED: { code: C.CONFLICT, status: 409, en: 'Set the company state in company settings before creating a purchase document.' },
  PURCHASE_CONVERSION_SOURCE_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The source document {{documentId}} cannot be converted.' },
  PURCHASE_CONVERSION_EXCEEDS_REMAINING: { code: C.VALIDATION_FAILED, status: 422, en: 'Line {{lineNo}} exceeds the remaining quantity ({{remaining}}).' },
  PURCHASE_CONVERSION_LINE_MISMATCH: { code: C.VALIDATION_FAILED, status: 422, en: 'Line {{lineNo}} does not match its source line.' },
  PURCHASE_DOCUMENT_HAS_DEPENDENTS: { code: C.CONFLICT, status: 409, en: 'This document has {{count}} dependent {{documentType}} document(s), so it cannot be changed.' },
  PURCHASE_DEBIT_NOTE_BILL_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The original bill is missing, not posted or belongs to another supplier.' },
  PURCHASE_DEBIT_NOTE_EXCEEDS_BILL: { code: C.VALIDATION_FAILED, status: 422, en: 'Line {{lineNo}} exceeds what is left to debit on the bill ({{remaining}}).' },
  PURCHASE_DEBIT_NOTE_LINE_MISMATCH: { code: C.VALIDATION_FAILED, status: 422, en: 'Line {{lineNo}} does not match a bill line.' },
  PURCHASE_DEBIT_NOTE_DATE_BEFORE_BILL: { code: C.VALIDATION_FAILED, status: 422, en: 'The debit note date cannot be before the bill date.' },
  PURCHASE_DEBIT_NOTE_REASON_REQUIRED: { code: C.VALIDATION_FAILED, status: 422, en: 'Give a reason for the debit note before submitting or posting it.' },
  PURCHASE_ATTACHMENT_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Attachment not found.' },
  PURCHASE_ATTACHMENT_TYPE_INVALID: { code: C.VALIDATION_FAILED, status: 415, en: 'An attachment must be a PDF, JPEG, PNG or WebP file.' },
  PURCHASE_ATTACHMENT_TOO_LARGE: { code: C.VALIDATION_FAILED, status: 413, en: 'The attachment is larger than {{maxBytes}} bytes.' },
  PURCHASE_ATTACHMENT_LIMIT: { code: C.CONFLICT, status: 409, en: 'A document can have at most {{max}} attachments.' },
  PURCHASE_ATTACHMENT_DUPLICATE: { code: C.CONFLICT, status: 409, en: 'This file is already attached to the document.' },
  PURCHASE_ATTACHMENT_LOCKED: { code: C.CONFLICT, status: 409, en: 'Attachments of this document can no longer be changed.' },
  PURCHASE_PARTY_HAS_DOCUMENTS: { code: C.CONFLICT, status: 409, en: 'This party has purchase documents, so it cannot become a customer only.' },
  PURCHASE_PDF_UNAVAILABLE: { code: C.PARSER_UNAVAILABLE, status: 503, en: 'The PDF could not be produced right now. If the PDF browser is not installed, run: pnpm --filter @books/backend exec playwright install chromium' },
  EXPENSE_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Expense not found.' },
  EXPENSE_STATE_INVALID: { code: C.CONFLICT, status: 409, en: 'This expense is {{status}}, so it cannot be {{action}}.' },
  EXPENSE_VERSION_CONFLICT: { code: C.CONFLICT, status: 409, en: 'This expense changed since you opened it (now version {{current}}). Refresh and try again.' },
  EXPENSE_IDEMPOTENCY_MISMATCH: { code: C.CONFLICT, status: 409, en: 'This idempotency key was already used with different content.' },
  EXPENSE_FEATURE_DISABLED: { code: C.CONFLICT, status: 409, en: 'The "{{feature}}" feature is turned off for this company.' },
  EXPENSE_CATEGORY_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The category on line {{lineNo}} is missing or inactive.' },
  EXPENSE_CATEGORY_LEDGER_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The category on line {{lineNo}} has no active expense ledger.' },
  EXPENSE_TAX_RATE_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The GST rate on line {{lineNo}} is not valid.' },
  EXPENSE_RCM_NEEDS_TAX_RATE: { code: C.VALIDATION_FAILED, status: 422, en: 'Line {{lineNo}} is reverse charge, which needs a GST rate.' },
  EXPENSE_PAID_FROM_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'Choose an active cash or bank ledger to pay from.' },
  EXPENSE_PARTY_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'Choose an active supplier.' },
  EXPENSE_PARTY_REQUIRED: { code: C.VALIDATION_FAILED, status: 422, en: 'An expense on credit needs a supplier.' },
  EXPENSE_VENDOR_GSTIN_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The vendor GSTIN is not valid.' },
  EXPENSE_VENDOR_STATE_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The vendor state is not valid.' },
  EXPENSE_PLACE_OF_SUPPLY_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: '"{{code}}" is not a valid place of supply.' },
  EXPENSE_TOTAL_ZERO: { code: C.VALIDATION_FAILED, status: 422, en: 'The expense total must be above zero.' },
  EXPENSE_VENDOR_BILL_DATE_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The vendor bill date cannot be after the expense date.' },
  EXPENSE_DUE_DATE_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The due date cannot be before the bill date.' },
  EXPENSE_VENDOR_BILL_DUPLICATE: { code: C.CONFLICT, status: 409, en: 'A posted expense with vendor bill number "{{number}}" already exists for this vendor in that financial year.' },
  EXPENSE_RCM_REQUIRES_GSTIN: { code: C.CONFLICT, status: 409, en: 'Line {{lineNo}} is reverse charge, which needs a company GSTIN.' },
  EXPENSE_ROUND_OFF_LEDGER_MISSING: { code: C.CONFLICT, status: 409, en: 'The round-off ledger is not set up for this company.' },
  EXPENSE_COMPANY_STATE_REQUIRED: { code: C.CONFLICT, status: 409, en: 'Set the company state in company settings before creating an expense.' },
  EXPENSE_PARTY_HAS_DOCUMENTS: { code: C.CONFLICT, status: 409, en: 'This party has expenses, so it cannot become a customer only.' },
  EXPENSE_RECEIPT_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Receipt not found.' },
  EXPENSE_RECEIPT_TYPE_INVALID: { code: C.VALIDATION_FAILED, status: 415, en: 'A receipt must be a PDF, JPEG, PNG or WebP file.' },
  EXPENSE_RECEIPT_TOO_LARGE: { code: C.VALIDATION_FAILED, status: 413, en: 'The receipt is larger than {{maxBytes}} bytes.' },
  EXPENSE_RECEIPT_LIMIT: { code: C.CONFLICT, status: 409, en: 'An expense can have at most {{max}} receipts.' },
  EXPENSE_RECEIPT_DUPLICATE: { code: C.CONFLICT, status: 409, en: 'This receipt was already uploaded.' },
  EXPENSE_RECEIPT_LOCKED: { code: C.CONFLICT, status: 409, en: 'Receipts of this expense can no longer be changed.' },
  EXPENSE_RECEIPT_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The receipt cannot be linked to this expense.' },
  EXPENSE_RECEIPT_STATE_INVALID: { code: C.CONFLICT, status: 409, en: 'The receipt is {{status}}, so this action is not possible.' },
  EXPENSE_RECURRING_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Recurring expense not found.' },
  EXPENSE_RECURRING_STATE_INVALID: { code: C.CONFLICT, status: 409, en: 'This recurring expense is {{status}}, so this action is not possible.' },
  EXPENSE_RECURRING_TEMPLATE_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The expense template is not valid ({{reason}}).' },
  EXPENSE_RECURRING_SCHEDULE_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The schedule is not valid.' },
  EXPENSE_RECURRING_OWNER_NO_ACCESS: { code: C.CONFLICT, status: 409, en: 'The person who owns this recurring expense can no longer create expenses in this company.' },
  ACCOUNTING_LEDGER_DEFAULT_CONFLICT: { code: C.CONFLICT, status: 409, en: 'A ledger named "{{name}}" already exists in another group, so the "{{key}}" default cannot be set up.' },
  // ------------------------------------------------------------ banking (T-1601)
  BANKING_DOCUMENT_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Banking document not found.' },
  BANKING_STATE_INVALID: { code: C.CONFLICT, status: 409, en: 'This banking document is {{status}}, so it cannot be {{action}}.' },
  BANKING_VERSION_CONFLICT: { code: C.CONFLICT, status: 409, en: 'This banking document changed since you opened it. Refresh and try again.' },
  BANKING_IDEMPOTENCY_MISMATCH: { code: C.CONFLICT, status: 409, en: 'This idempotency key was already used with different content.' },
  BANKING_CASH_BANK_LEDGER_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The cash or bank account is missing, inactive or not a cash or bank ledger.' },
  BANKING_COUNTERPARTY_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The party or ledger on this document cannot be used ({{reason}}).' },
  BANKING_PARTY_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The party is missing or inactive.' },
  BANKING_ALLOCATION_TARGET_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The document on allocation line {{lineNo}} cannot be settled ({{reason}}).' },
  BANKING_ALLOCATION_EXCEEDS_BALANCE: { code: C.CONFLICT, status: 409, en: 'Line {{lineNo}} allocates more than the balance of {{targetNumber}}, which is {{balance}}.' },
  BANKING_ALLOCATION_EXCEEDS_AMOUNT: { code: C.VALIDATION_FAILED, status: 422, en: 'The allocations total {{allocated}}, which is more than the amount {{amount}}.' },
  BANKING_TARGET_HAS_ALLOCATIONS: { code: C.CONFLICT, status: 409, en: '{{number}} has {{count}} receipts or payments against it. Void or reallocate them first.' },
  BANKING_VOUCHER_NOT_SETTLEABLE: { code: C.VALIDATION_FAILED, status: 422, en: 'This entry cannot be matched to invoices or bills ({{reason}}).' },
  BANKING_SETTLEMENT_EXCEEDS_UNSETTLED: { code: C.VALIDATION_FAILED, status: 422, en: 'The matches total {{requested}}, which is more than the unmatched amount of {{unsettled}}.' },
  BANKING_SETTLEMENT_CHANGED: { code: C.CONFLICT, status: 409, en: 'The matches on this entry changed since you opened it. Refresh and try again.' },
  BANKING_VOUCHER_SETTLED: { code: C.CONFLICT, status: 409, en: 'This entry is matched to {{count}} invoices or bills. Remove the matches first.' },
  BANKING_CHEQUE_POST_DATED: { code: C.CONFLICT, status: 409, en: 'The cheque is dated {{chequeDate}}, which is after the document date, so it cannot be posted yet.' },
  BANKING_CHEQUE_NUMBER_USED: { code: C.CONFLICT, status: 409, en: 'Cheque number {{number}} is already used on this bank account.' },
  BANKING_CHEQUE_STATE_INVALID: { code: C.CONFLICT, status: 409, en: 'This cheque is {{status}}, so it cannot be {{action}}.' },
  BANKING_CHEQUE_CHARGES_NOT_ALLOWED: { code: C.CONFLICT, status: 409, en: 'This cheque is {{status}}, so bank charges cannot be added.' },
  BANKING_CHEQUE_CLEARED: { code: C.CONFLICT, status: 409, en: 'This cheque has already cleared the bank.' },
  BANKING_CONTRA_LEDGERS_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The two accounts of a contra entry are not valid ({{reason}}).' },
  BANKING_INSTRUMENT_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The payment mode does not fit the account ({{reason}}).' },
  BANKING_SALES_RECEIPT_RULES: { code: C.VALIDATION_FAILED, status: 422, en: 'A receipt from the sales screen must be a customer receipt fully allocated to invoices ({{reason}}).' },
  BANKING_RECON_ACCOUNT_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The bank account is missing, inactive or has no ledger.' },
  BANKING_RECON_ENTRY_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'A selected entry cannot be reconciled ({{reason}}).' },
  BANKING_RECON_ALREADY_MATCHED: { code: C.CONFLICT, status: 409, en: 'A selected entry is already reconciled.' },
  BANKING_RECON_UNBALANCED: { code: C.VALIDATION_FAILED, status: 422, en: 'The selected book entries total {{bookTotal}} but the statement lines total {{statementTotal}}.' },
  BANKING_RECON_SELECTION_CHANGED: { code: C.CONFLICT, status: 409, en: 'The entries changed since the proposal was made. Refresh and try again.' },
  BANKING_RECON_NOT_CONFIRMED: { code: C.VALIDATION_FAILED, status: 400, en: 'Reconciling needs explicit confirmation.' },
  BANKING_RECON_MATCH_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Reconciliation match not found.' },
  // Unused since 2026-10-24; remove with the web key.
  BANKING_DECISION_PENDING: { code: C.CONFLICT, status: 409, en: 'This is waiting for a product decision ({{decision}}) and is not available yet.' },
  // ------------------------------------------------------------ reports (T-1701)
  REPORTS_UNKNOWN: { code: C.NOT_FOUND, status: 404, en: 'There is no report called "{{key}}".' },
  REPORTS_NOT_AVAILABLE: { code: C.NOT_FOUND, status: 404, en: 'The report "{{key}}" is not available yet.' },
  REPORTS_EXPORT_NOT_CONFIRMED: { code: C.VALIDATION_FAILED, status: 400, en: 'Exporting a report needs explicit confirmation.' },
  REPORTS_EXPORT_TOO_LARGE: { code: C.VALIDATION_FAILED, status: 422, en: 'This report has {{rows}} rows, more than the export limit of {{limit}}. Narrow the dates or filters.' },
  REPORTS_PDF_UNAVAILABLE: { code: C.INTERNAL, status: 503, en: 'PDF export is not available right now. Try Excel instead, or try again later.' },
  REPORTS_PARAMS_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'Some report filters are not valid.' },
  REPORTS_RANGE_TOO_LONG: { code: C.VALIDATION_FAILED, status: 422, en: 'The date range is too long. Choose at most {{maxDays}} days.' },
  // ------------------------------------------------------------ payment tracking (T-1712)
  PAYMENT_REMINDER_NO_RECIPIENT: { code: C.VALIDATION_FAILED, status: 422, en: 'This customer has no email address. Enter at least one recipient.' },
  PAYMENT_REMINDER_NOTHING_DUE: { code: C.CONFLICT, status: 409, en: 'This customer has nothing outstanding, so there is nothing to remind about.' },
  PAYMENT_REMINDER_TOO_SOON: { code: C.CONFLICT, status: 409, en: 'A reminder was already sent to this customer today (last at {{lastSentAt}}). Send another only if you are sure.' },
  PAYMENT_REMINDER_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Reminder not found.' },
  PAYMENT_PARTY_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'This party cannot be used here ({{reason}}).' },
  PAYMENT_FOLLOW_UP_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Follow-up not found.' },
  PAYMENT_FOLLOW_UP_ASSIGNEE_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The person you chose cannot be assigned follow-ups in this company.' },
  PAYMENT_FOLLOW_UP_STATE_INVALID: { code: C.CONFLICT, status: 409, en: 'This follow-up is already {{status}} and can no longer be changed.' },
  PAYMENT_FOLLOW_UP_VERSION_CONFLICT: { code: C.CONFLICT, status: 409, en: 'Someone else changed this follow-up. Refresh and try again.' },
  // ------------------------------------------------------------ client requests (T-1801)
  NOTIFICATION_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'This alert is no longer available.' },
  CLIENT_REQUEST_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Request not found.' },
  CLIENT_REQUEST_SIDE_INVALID: { code: C.FORBIDDEN, status: 403, en: 'Your access does not allow this action on client requests.' },
  CLIENT_REQUEST_KIND_NOT_ALLOWED: { code: C.FORBIDDEN, status: 403, en: 'A {{side}} user cannot do this on a {{kind}} request.' },
  CLIENT_REQUEST_NO_FIRM: { code: C.CONFLICT, status: 409, en: 'This company has no accounting firm to ask. Questions go to the firm that manages your books.' },
  CLIENT_REQUEST_LINK_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The item you linked cannot be used here ({{reason}}).' },
  CLIENT_REQUEST_STATE_INVALID: { code: C.CONFLICT, status: 409, en: 'This request is {{status}}, so this action is not possible.' },
  CLIENT_REQUEST_VERSION_CONFLICT: { code: C.CONFLICT, status: 409, en: 'Someone else changed this request. Refresh and try again.' },
  CLIENT_REQUEST_NOT_RAISER: { code: C.FORBIDDEN, status: 403, en: 'Only the side that raised this request, and the person who created it or a manager, can do this.' },
  CLIENT_REQUEST_DUE_DATE_PAST: { code: C.VALIDATION_FAILED, status: 422, en: 'The due date cannot be in the past.' },
  CLIENT_REQUEST_FILE_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'File not found.' },
  CLIENT_REQUEST_FILE_TYPE_UNSUPPORTED: { code: C.VALIDATION_FAILED, status: 415, en: '{{fileName}} is not a supported file. Attach a PDF, image (JPG, PNG, WebP), Excel (XLSX, XLS) or CSV file.' },
  CLIENT_REQUEST_FILE_TOO_LARGE: { code: C.VALIDATION_FAILED, status: 413, en: 'A file is larger than the {{maxBytes}}-byte limit (10 MB per file).' },
  CLIENT_REQUEST_FILE_EMPTY: { code: C.VALIDATION_FAILED, status: 422, en: 'A file you attached is empty.' },
  CLIENT_REQUEST_FILE_LIMIT: { code: C.CONFLICT, status: 409, en: 'A request can hold at most {{max}} files. Remove one or start a new request.' },
  CLIENT_REQUEST_FILE_DUPLICATE: { code: C.CONFLICT, status: 409, en: '{{fileName}} is already on this request (uploaded {{uploadedAt}}).' },
  CLIENT_REQUEST_FILE_NOT_OWNER: { code: C.FORBIDDEN, status: 403, en: 'Only the person who uploaded a file can remove it.' },
  CLIENT_REQUEST_FILE_LOCKED: { code: C.CONFLICT, status: 409, en: 'A file can be removed only within 24 hours of uploading it.' },
  CLIENT_REQUEST_MULTIPART_INVALID: { code: C.VALIDATION_FAILED, status: 400, en: 'The upload must have the text fields first, then 1 to 5 files in the "file" field.' },
  DOCUMENT_FILE_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'File not found.' },
  DOCUMENT_FILE_TYPE_UNSUPPORTED: { code: C.VALIDATION_FAILED, status: 415, en: '{{fileName}} is not a supported file. Add a PDF, image (JPG, PNG, WebP), Excel (XLSX, XLS) or CSV file.' },
  DOCUMENT_FILE_TOO_LARGE: { code: C.VALIDATION_FAILED, status: 413, en: 'A file is larger than the {{maxBytes}}-byte limit (10 MB per file).' },
  DOCUMENT_FILE_EMPTY: { code: C.VALIDATION_FAILED, status: 422, en: '{{fileName}} is empty.' },
  DOCUMENT_FILE_DUPLICATE: { code: C.CONFLICT, status: 409, en: '{{fileName}} is already in Files.' },
  DOCUMENT_FILE_FOLDER_NOT_ALLOWED: { code: C.FORBIDDEN, status: 403, en: 'Your role cannot use this folder.' },
  DOCUMENT_FILE_REMOVE_NOT_ALLOWED: { code: C.FORBIDDEN, status: 403, en: 'Only the person who added a file, or someone who can delete accounting entries, can remove it.' },
  DOCUMENT_FILE_OPEN_NOT_ALLOWED: { code: C.FORBIDDEN, status: 403, en: 'Your role can see that this file exists but cannot download it.' },
  DOCUMENT_FILE_MULTIPART_INVALID: { code: C.VALIDATION_FAILED, status: 400, en: 'The upload must have the text fields first, then 1 to 10 files in the "file" field.' },
  // ------------------------------------------------------------- firm tasks (T-2601, T-2602)
  TASK_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Task not found.' },
  TASK_NOT_ALLOWED: { code: C.FORBIDDEN, status: 403, en: 'Only the person this task is assigned to, the person who created it or a manager can do this.' },
  TASK_VERSION_CONFLICT: { code: C.CONFLICT, status: 409, en: 'Someone else changed this just now. Refresh and try again.' },
  TASK_DUE_DATE_PAST: { code: C.VALIDATION_FAILED, status: 422, en: 'The due date cannot be in the past.' },
  TASK_CLIENT_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'Choose a client your firm is working with and that you have access to.' },
  TASK_ASSIGNEE_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'This person cannot take the task. They must be in your firm and assigned to this client.' },
  TASK_ASSIGN_NOT_ALLOWED: { code: C.FORBIDDEN, status: 403, en: 'Only a manager can give work to someone else. You can take an unassigned task yourself.' },
  TASK_RULE_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Repeating work not found.' },
  TASK_RULE_NOT_ALLOWED: { code: C.FORBIDDEN, status: 403, en: 'Only the firm owner can set up repeating work, because it creates tasks for every client.' },
  TASK_RULE_LIMIT: { code: C.CONFLICT, status: 409, en: 'A firm can have at most {{max}} kinds of repeating work. Delete one you no longer use.' },
  STATEMENT_TXN_RECONCILED: { code: C.CONFLICT, status: 409, en: 'This transaction is reconciled with the books. Undo the match first.' },
  // ------------------------------------------------------------- T-1901
  GST_COMPANY_NOT_REGISTERED: { code: C.CONFLICT, status: 409, en: 'Add the GSTIN and state of this company before preparing GST returns.' },
  GST_PERIOD_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'This return period is not valid. Choose a month or quarter from July 2017 up to the current month.' },
  GST_RATE_NOT_ZERO: { code: C.VALIDATION_FAILED, status: 422, en: 'Only 0% tax rates can be classified as nil rated, exempt or non-GST.' },
  GST_TAX_RATE_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Tax rate not found.' },
  GST_UQC_UNKNOWN: { code: C.VALIDATION_FAILED, status: 422, en: '{{uqc}} is not a GST unit quantity code.' },
  GST_SETTINGS_VERSION_CONFLICT: { code: C.CONFLICT, status: 409, en: 'The GST settings were changed by someone else. Refresh and try again.' },
  GST_RULE_KEY_UNKNOWN: { code: C.VALIDATION_FAILED, status: 422, en: 'This GST rule does not exist.' },
  GST_RULE_VALUE_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The value is not valid for this rule ({{kind}}).' },
  GST_SECTION_UNKNOWN: { code: C.NOT_FOUND, status: 404, en: 'This GSTR-1 section does not exist.' },
  GST_RULE_DUPLICATE: { code: C.CONFLICT, status: 409, en: 'This rule already has a value from that date. Choose a later date, or add a new row for a different date.' },
  GST_2B_FILE_TYPE: { code: C.VALIDATION_FAILED, status: 415, en: 'Upload the GSTR-2B file as a .json or .xlsx file downloaded from the GST portal.' },
  GST_2B_FILE_TOO_LARGE: { code: C.VALIDATION_FAILED, status: 413, en: 'This GSTR-2B file is too large ({{maxBytes}} bytes allowed).' },
  GST_2B_DUPLICATE_FILE: { code: C.CONFLICT, status: 409, en: 'This GSTR-2B file is already uploaded and active.' },
  GST_2B_UPLOAD_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'GSTR-2B upload not found.' },
  GST_2B_UPLOAD_STATE_INVALID: { code: C.CONFLICT, status: 409, en: 'The upload is {{status}}, so this action is not possible.' },
  GST_2B_GSTIN_MISMATCH: { code: C.VALIDATION_FAILED, status: 422, en: 'The GSTIN in this file is not the GSTIN of this company. Upload the 2B of this company.' },
  GST_2B_PERIOD_MISSING: { code: C.VALIDATION_FAILED, status: 422, en: 'The return period could not be found in this file.' },
  GST_2B_PERIOD_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The return period in this file is not valid (it is before July 2017 or after the current month).' },
  GST_2B_JSON_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'This file is not a GSTR-2B JSON downloaded from the GST portal.' },
  GST_2B_PARSER_FAILED: { code: C.VALIDATION_FAILED, status: 422, en: 'The Excel file could not be read. Try again, or upload the JSON file from the portal.' },
  GST_EXPORT_NOT_CONFIRMED: { code: C.VALIDATION_FAILED, status: 422, en: 'Exporting a GST return file needs explicit confirmation.' },
  GST_EXPORT_FORMAT_UNKNOWN: { code: C.VALIDATION_FAILED, status: 422, en: 'This export format is not available. Choose the offline-tool JSON, the offline-tool Excel or the working paper.' },
  // ------------------------------------------------------------- T-2101
  IMPORT_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'This import was not found.' },
  IMPORT_STATE_INVALID: { code: C.CONFLICT, status: 409, en: 'This import is at another step now, so this action is not possible. Refresh the page.' },
  IMPORT_VERSION_CONFLICT: { code: C.CONFLICT, status: 409, en: 'Someone else changed this import. Refresh the page and try again.' },
  IMPORT_FILE_TYPE: { code: C.VALIDATION_FAILED, status: 415, en: 'Choose the .xml files Tally exported, or .xlsx or .csv files from any other software.' },
  IMPORT_FILE_TOO_LARGE: { code: C.VALIDATION_FAILED, status: 413, en: 'This file is larger than {{maxMb}} MB. Export a shorter period, for example one year at a time.' },
  IMPORT_FILES_MIXED: { code: C.VALIDATION_FAILED, status: 422, en: 'Bring in Tally files and spreadsheets separately.' },
  IMPORT_FILE_UNREADABLE: { code: C.VALIDATION_FAILED, status: 422, en: 'This file is damaged or cut short, so it could not be read. Export it again and upload the new file.' },
  IMPORT_NOTHING_FOUND: { code: C.VALIDATION_FAILED, status: 422, en: 'No accounts or entries were found in this file. In Tally, export Masters and Transactions in the XML (Data Interchange) format.' },
  IMPORT_NOT_READY: { code: C.CONFLICT, status: 409, en: 'Answer the questions on the Match step before you import.' },
  IMPORT_HAS_PROBLEMS: { code: C.CONFLICT, status: 409, en: '{{count}} rows have problems. Fix them in the old software and upload again, or choose to leave them out.' },
  IMPORT_OUT_OF_DATE: { code: C.CONFLICT, status: 409, en: 'Your books changed after this preview was made, so nothing was imported. Check the new preview and import again.' },
  IMPORT_FAILED: { code: C.INTERNAL, status: 500, en: 'Something went wrong and nothing was changed in your books. Try again.' },
  BOOKS_EXPORT_TOO_LARGE: { code: C.VALIDATION_FAILED, status: 422, en: 'This period has more than {{max}} entries. Choose a shorter period.' },
  BOOKS_EXPORT_RANGE_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The end date must be on or after the start date.' },
  // ------------------------------------------------------------- T-1906
  GST_2B_NOT_UPLOADED: { code: C.CONFLICT, status: 409, en: 'Upload the GSTR-2B for this month before matching it with your books.' },
  GST_ITC_ROW_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'This GSTR-2B entry was not found in the active upload for this month.' },
  GST_ITC_DOCUMENT_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'This bill or expense was not found.' },
  GST_ITC_DOCUMENT_TAKEN: { code: C.CONFLICT, status: 409, en: 'This bill or expense is already linked to another GSTR-2B entry.' },
  GST_ITC_DECISION_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'This decision is not possible for this GSTR-2B entry.' },
  // ------------------------------------------------------------- T-1908
  GST_RETURN_STATE_INVALID: { code: C.CONFLICT, status: 409, en: 'This return is {{status}}, so this action is not possible.' },
  GST_DUE_RULE_MISSING: { code: C.INTERNAL, status: 500, en: 'The GST due-date rule for {{key}} is not configured for this date.' },
  GST_RETURN_VERSION_CONFLICT: { code: C.CONFLICT, status: 409, en: 'This return period was changed by someone else. Refresh and try again.' },
  GST_RETURN_FILED_ON_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The filing date must fall between the first day of the return period and today.' },
  GST_RETURN_ARN_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The ARN must be 15 letters and digits.' },
  GST_RETURN_REASON_REQUIRED: { code: C.VALIDATION_FAILED, status: 422, en: 'Give a reason of at least 10 characters to reopen a filed return.' },
  GST_SNAPSHOT_TOO_LARGE: { code: C.VALIDATION_FAILED, status: 422, en: 'This return is too large to keep a snapshot of. Contact support.' },
  GST_RETURN_TYPE_UNKNOWN: { code: C.NOT_FOUND, status: 404, en: 'This return type does not exist.' },
  // ------------------------------------------------------------- T-1909
  GST_SETOFF_EXISTS: { code: C.CONFLICT, status: 409, en: 'A {{status}} voucher for this return already exists. Open it, or discard it to create a new one.' },
  GST_SETOFF_NOTHING: { code: C.VALIDATION_FAILED, status: 422, en: 'There is no GST liability or credit in this period, so there is nothing to book.' },
  GST_SETOFF_BANK_LEDGER_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'Choose a cash or bank account to pay the GST from.' },
  GST_SETOFF_ACCOUNTING_PERMISSION: { code: C.FORBIDDEN, status: 403, en: 'You need permission to create accounting vouchers to book GST entries.' },
  // ------------------------------------------------------------- T-4901 (M13)
  TDS_SECTION_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'Choose a payment type from the list. This one does not apply on this date.' },
  TDS_SECTION_PAYEE_MISMATCH: { code: C.VALIDATION_FAILED, status: 422, en: 'This contract type does not match the PAN. Use the individual or HUF type for an individual, and the other type for a company or firm.' },
  TDS_DATE_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The date must be on or after {{from}} and not in the future.' },
  TDS_PARTY_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'This party is missing, inactive or has no ledger account.' },
  TDS_SOURCE_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'Tax can only be recorded on a posted bill, payable expense or invoice of this party.' },
  TDS_BASE_EXCEEDS_DOCUMENT: { code: C.VALIDATION_FAILED, status: 422, en: 'Only {{remaining}} of this document is left to record tax on.' },
  TDS_CERTIFICATE_RATE_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'A lower-rate certificate must be below the normal rate of {{rate}}%, and the party must have a PAN.' },
  TDS_TAX_ZERO: { code: C.VALIDATION_FAILED, status: 422, en: 'The tax on this amount comes to zero, so there is nothing to record.' },
  TDS_ACCOUNTING_PERMISSION: { code: C.FORBIDDEN, status: 403, en: 'You need permission to create accounting vouchers to record this tax.' },
  TDS_ENTRY_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'This tax entry does not exist.' },
  TDS_ENTRY_STATE_INVALID: { code: C.CONFLICT, status: 409, en: 'This cannot be done while the tax entry is {{state}}.' },
  TDS_DEPOSIT_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'This tax payment does not exist.' },
  TDS_DEPOSIT_STATE_INVALID: { code: C.CONFLICT, status: 409, en: 'This tax payment is already cancelled.' },
  TDS_DEPOSIT_ENTRIES_INVALID: { code: C.CONFLICT, status: 409, en: '{{count}} of the chosen entries can no longer be paid. Refresh and choose again.' },
  TDS_DEPOSIT_DATE_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The payment date cannot be before the latest deduction ({{from}}) or in the future.' },
  TDS_BANK_LEDGER_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'Choose a cash or bank account to pay the tax from.' },
  TDS_VOUCHER_LINKED: { code: C.CONFLICT, status: 409, en: 'This voucher belongs to a tax record. Cancel it from the TDS and TCS page instead.' },
  TDS_ENTRY_IN_DEPOSIT: { code: C.CONFLICT, status: 409, en: 'This tax is already part of a payment to the government. Cancel that payment first.' },
  TDS_SOURCE_HAS_ENTRY: { code: C.CONFLICT, status: 409, en: 'Tax is recorded on this document. Cancel the tax entry first.' },
  TDS_SETTINGS_VERSION_CONFLICT: { code: C.CONFLICT, status: 409, en: 'These settings were changed by someone else. Refresh and try again.' },
  TDS_EXPORT_CONFIRM_REQUIRED: { code: C.VALIDATION_FAILED, status: 400, en: 'Confirm that you want to download this working paper.' },
  BRAND_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Brand not found.' },
  WEBSITE_LEAD_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'This request no longer exists.' },
  BRAND_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The brand is not valid: {{detail}}' },
  BRAND_COLOR_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: '"{{token}}" must be a #RRGGBB colour ({{mode}} mode); the overlay must be rgba().' },
  BRAND_FONT_NOT_ALLOWED: { code: C.VALIDATION_FAILED, status: 422, en: 'This font is not on the allowed list.' },
  BRAND_RADIUS_NOT_ALLOWED: { code: C.VALIDATION_FAILED, status: 422, en: 'This corner radius is not on the allowed list.' },
  BRAND_CONTRAST_FAILED: { code: C.VALIDATION_FAILED, status: 422, en: '{{count}} colour pairs do not have enough contrast. See the details.' },
  BRAND_FIELD_FORBIDDEN: { code: C.FORBIDDEN, status: 403, en: 'You cannot change "{{field}}" on a brand.' },
  BRAND_VERSION_CONFLICT: { code: C.CONFLICT, status: 409, en: 'This brand was changed by someone else. Reload and try again.' },
  BRAND_PARTNER_TAKEN: { code: C.CONFLICT, status: 409, en: 'This partner already has a brand. Unassign it first.' },
  BRAND_DEFAULT_IMMUTABLE: { code: C.VALIDATION_FAILED, status: 422, en: 'The platform default brand cannot be assigned or archived.' },
  BRAND_ASSIGNED: { code: C.CONFLICT, status: 409, en: 'Unassign this brand from its partner before archiving it.' },
  BRAND_ARCHIVED: { code: C.CONFLICT, status: 409, en: 'This brand is archived. Restore it first.' },
  BRAND_NOT_ARCHIVED: { code: C.CONFLICT, status: 409, en: 'This brand is not archived.' },
  BRAND_ASSET_TOO_LARGE: { code: C.VALIDATION_FAILED, status: 413, en: 'The image is larger than {{maxBytes}} bytes.' },
  BRAND_ASSET_TYPE: { code: C.VALIDATION_FAILED, status: 422, en: 'Upload a PNG, JPEG or WebP logo, or a PNG or ICO favicon. SVG is not accepted.' },
  BRAND_ASSET_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'This brand has no uploaded file of that kind.' },
  // ------------------------------------------------------------ audit (T-4701)
  AUDIT_ENTRY_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Audit entry not found.' },
  AUDIT_EXPORT_NOT_CONFIRMED: { code: C.VALIDATION_FAILED, status: 400, en: 'Confirm the export before downloading the audit log.' },
  AUDIT_EXPORT_TOO_LARGE: { code: C.VALIDATION_FAILED, status: 422, en: 'This export has {{rows}} rows; the limit is {{limit}}. Narrow the filters and try again.' },
  // -------------------------------------------- year-end closing and ITR working papers (T-2001 to T-2006)
  YEAR_END_FY_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Financial year not found.' },
  YEAR_END_ALREADY_CLOSED: { code: C.CONFLICT, status: 409, en: 'This financial year is already closed.' },
  YEAR_END_NOT_CLOSED: { code: C.CONFLICT, status: 409, en: 'This financial year is not closed.' },
  YEAR_END_BLOCKED: { code: C.CONFLICT, status: 409, en: 'This year cannot be closed yet. Fix these first: {{codes}}.' },
  YEAR_END_WARNINGS_NOT_ACKNOWLEDGED: { code: C.CONFLICT, status: 409, en: 'Review and tick every warning before closing. Not ticked: {{codes}}.' },
  YEAR_END_TARGET_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'The ledgers or shares for the profit transfer are not valid ({{reason}}).' },
  YEAR_END_LATER_YEAR_CLOSED: { code: C.CONFLICT, status: 409, en: 'The later year {{label}} is closed. Reopen that year first.' },
  YEAR_END_REASON_REQUIRED: { code: C.VALIDATION_FAILED, status: 422, en: 'Give a reason of {{min}} to {{max}} characters.' },
  ACCOUNTING_YEAR_END_VOUCHER_PROTECTED: { code: C.CONFLICT, status: 409, en: 'This entry was made by the year-end closing. Reopen the year to change it.' },
  ITR_PACK_FY_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: 'Financial year not found.' },
  ITR_PACK_SECTION_UNKNOWN: { code: C.VALIDATION_FAILED, status: 422, en: 'There is no section called "{{key}}" in the working papers.' },
  ITR_PACK_NOTHING_TO_EXPORT: { code: C.VALIDATION_FAILED, status: 422, en: 'None of the chosen sections can be exported.' },
  PRACTICE_YEAR_END_FY_INVALID: { code: C.VALIDATION_FAILED, status: 422, en: 'Choose a financial year that starts between 2000 and 2100.' },
  // Specialist features (fixed assets, loans, leads, payroll, projects, procurement, manufacturing, shop billing, foreign currency): shared refusals
  MODULE_FEATURE_DISABLED: { code: C.CONFLICT, status: 409, en: "This feature is switched off for this company. Turn it on under Settings, Features." },
  MODULE_RECORD_NOT_FOUND: { code: C.NOT_FOUND, status: 404, en: "This record no longer exists." },
  MODULE_VERSION_CONFLICT: { code: C.CONFLICT, status: 409, en: "Someone else changed this record. Reload it and try again." },
  MODULE_STATE_INVALID: { code: C.CONFLICT, status: 409, en: "This action is not possible in the record's current status." },
  MODULE_NAME_TAKEN: { code: C.CONFLICT, status: 409, en: "\"{{name}}\" is already used by another record." },
  // Fixed assets
  ASSET_NOTHING_DUE: { code: C.CONFLICT, status: 409, en: "There is no depreciation to charge up to this date." },
  ASSET_FIGURES_LOCKED: { code: C.CONFLICT, status: 409, en: "Depreciation is already posted for this asset. Undo it before changing cost, dates or method." },
  ASSET_RUN_NOT_LATEST: { code: C.CONFLICT, status: 409, en: "Only the latest depreciation run can be undone, and not after one of its assets was disposed of." },
  ASSET_DISPOSAL_DATE_INVALID: { code: C.CONFLICT, status: 409, en: "The disposal date must be after {{after}}, the last day depreciation was charged." },
  // Loans
  LOAN_PAYMENT_TOO_LARGE: { code: C.CONFLICT, status: 409, en: "Only {{outstanding}} is left to pay on this loan." },
  LOAN_REPAYMENT_NOT_LATEST: { code: C.CONFLICT, status: 409, en: "Only the latest repayment can be undone, and not after the interest rate was changed." },
  // Sales leads
  LEAD_STAGE_IN_USE: { code: C.CONFLICT, status: 409, en: "This stage is still needed: it has leads on it, or it is the won or lost stage." },
  LEAD_HAS_NO_ITEMS: { code: C.CONFLICT, status: 409, en: "Add the items the lead wants before starting a quotation." },
  // Payroll
  PAYROLL_MONTH_EXISTS: { code: C.CONFLICT, status: 409, en: "{{month}} already has a pay run." },
  PAYROLL_NOBODY_TO_PAY: { code: C.CONFLICT, status: 409, en: "No employee has a salary set for this month. Add employees and their pay first." },
  PAYROLL_NET_NEGATIVE: { code: C.CONFLICT, status: 409, en: "The deductions of {{name}} are more than the pay. Lower them before approving." },
  PAYROLL_PAID_OUT: { code: C.CONFLICT, status: 409, en: "Undo the payments of this month before reopening it." },
  PAYROLL_NOTHING_DUE: { code: C.CONFLICT, status: 409, en: "There is nothing left to pay here." },
  PAYROLL_MONTH_CLOSED: { code: C.CONFLICT, status: 409, en: "{{month}} is already approved. Choose a later date, or reopen that month first." },
  // Job costing
  PROJECT_TIME_BILLED: { code: C.CONFLICT, status: 409, en: "This time is already on an invoice. Discard or void that invoice first." },
  PROJECT_NO_CUSTOMER: { code: C.CONFLICT, status: 409, en: "Choose the customer of this project before invoicing it." },
  PROJECT_CLOSED: { code: C.CONFLICT, status: 409, en: "This project is finished. Set it back to active to add to it." },
  PROJECT_ENTRY_NOT_USABLE: { code: C.CONFLICT, status: 409, en: "Only a posted entry with income or expenses can be added to a project." },
  // Procurement
  REQUISITION_OWN_APPROVAL: { code: C.CONFLICT, status: 409, en: "Someone else has to approve your own request." },
  REQUISITION_ALREADY_ORDERED: { code: C.CONFLICT, status: 409, en: "These items are already on a purchase order." },
  RECEIPT_ORDER_NOT_OPEN: { code: C.CONFLICT, status: 409, en: "Goods can be received only against an issued purchase order that is still open." },
  RECEIPT_ORDER_BILLED: { code: C.CONFLICT, status: 409, en: "The goods of this order entered stock with its bill, so they cannot be received again." },
  RECEIPT_ORDER_HAS_GOODS: { code: C.CONFLICT, status: 409, en: "Goods were received against this order. Undo those receipts first." },
  BILL_MATCH_DIFFERENCE: { code: C.CONFLICT, status: 409, en: "This bill differs from its order or from the goods received. Accept the difference in Bill check, or correct the bill." },
  NOTHING_TO_BILL: { code: C.CONFLICT, status: 409, en: "Everything received on this order is already billed." },
  // Manufacturing
  RECIPE_LOOP: { code: C.CONFLICT, status: 409, en: "{{item}} would end up being made from itself. Remove it from the materials." },
  RECIPE_EXISTS: { code: C.CONFLICT, status: 409, en: "{{item}} already has a recipe in use. Change that one, or switch it off first." },
  WORK_ORDER_STARTED: { code: C.CONFLICT, status: 409, en: "This order has already started. Undo its steps first." },
  PRODUCTION_UNDO_LATEST_ONLY: { code: C.CONFLICT, status: 409, en: "Only the newest step can be undone. Undo the later ones first." },
  // Shop billing
  POS_SHIFT_REQUIRED: { code: C.CONFLICT, status: 409, en: "Start your shift before you make a sale." },
  POS_SHIFT_OPEN: { code: C.CONFLICT, status: 409, en: "You already have a shift open. Close it first." },
  POS_NOT_READY: { code: C.CONFLICT, status: 409, en: "Choose the counter's cash account in the shop settings first." },
  POS_METHOD_OFF: { code: C.CONFLICT, status: 409, en: "This way of paying has no bank account yet. Choose one in the shop settings." },
  POS_TOTAL_CHANGED: { code: C.CONFLICT, status: 409, en: "The total is now {{total}}. Tell the customer and try again." },
  POS_PAYMENT_SHORT: { code: C.CONFLICT, status: 409, en: "{{amount}} is still to be paid." },
  POS_PAYMENT_OVER: { code: C.CONFLICT, status: 409, en: "Card and UPI payments are more than the total. Only cash can be given back as change." },
  POS_DISCOUNT_LIMIT: { code: C.CONFLICT, status: 409, en: "You can take at most {{percent}}% off {{item}}. Ask a manager for more." },
  POS_PRICE_MISSING: { code: C.CONFLICT, status: 409, en: "{{item}} has no selling price. Type one." },
} as const satisfies { [R in ErrorReason]: CatalogEntry };

export type { ErrorReasonParams };

const OPTIONAL_SEGMENT = /\[\[(.*?)(?:\|\|(.*?))?\]\]/g;
const PLACEHOLDER = /\{\{(\w+)\}\}/g;

/**
 * Renders an English template. `{{name}}` is replaced by the param. A missing
 * param leaves the placeholder unchanged and calls `onMissing` (a warning,
 * never a throw: this runs while building an error response).
 */
export function renderEn(
  template: string,
  params: Record<string, string | number> | undefined,
  onMissing?: (name: string) => void,
): string {
  const supplied = params ?? {};
  const withOptional = template.replace(OPTIONAL_SEGMENT, (_all, withParams: string, without: string | undefined) => {
    const names = [...withParams.matchAll(PLACEHOLDER)].map((match) => match[1]!);
    return names.every((name) => supplied[name] !== undefined) ? withParams : (without ?? '');
  });
  return withOptional.replace(PLACEHOLDER, (placeholder, name: string) => {
    const value = supplied[name];
    if (value === undefined) {
      onMissing?.(name);
      return placeholder;
    }
    return String(value);
  });
}
