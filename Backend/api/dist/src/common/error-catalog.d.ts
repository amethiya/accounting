import { type ErrorCode, type ErrorReasonParams } from '@books/shared';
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
export declare const ERROR_CATALOG: {
    readonly REQUEST_VALIDATION_FAILED: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "Validation failed.";
    };
    readonly REQUEST_BODY_INVALID_JSON: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "The request body is not valid JSON.";
    };
    readonly REQUEST_SORT_FIELD_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "\"{{field}}\" is not a sortable field. Allowed: {{allowed}}.";
    };
    readonly REQUEST_COMPANY_ID_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "X-Company-Id must be a UUID.";
    };
    readonly REQUEST_RATE_LIMITED: {
        readonly code: "RATE_LIMITED";
        readonly status: 429;
        readonly en: "Too many requests. Try again in {{retryAfterSeconds}} seconds.";
    };
    readonly INTERNAL_UNEXPECTED: {
        readonly code: "INTERNAL";
        readonly status: 500;
        readonly en: "An unexpected error occurred.";
    };
    readonly MASTERS_SYSTEM_GROUP_MISSING: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "Required system ledger group \"{{name}}\" is missing for this company — has masters been provisioned?";
    };
    readonly AUTH_INVALID_CREDENTIALS: {
        readonly code: "UNAUTHENTICATED";
        readonly status: 401;
        readonly en: "Invalid email or password.";
    };
    readonly AUTH_ACCOUNT_LOCKED: {
        readonly code: "ACCOUNT_LOCKED";
        readonly status: 401;
        readonly en: "This account is temporarily locked. Try again later.";
    };
    readonly AUTH_MFA_REQUIRED: {
        readonly code: "MFA_REQUIRED";
        readonly status: 401;
        readonly en: "An MFA code is required to complete login.";
    };
    readonly AUTH_MFA_CODE_INVALID: {
        readonly code: "UNAUTHENTICATED";
        readonly status: 401;
        readonly en: "Invalid MFA code.";
    };
    readonly AUTH_MFA_ENROLLMENT_NOT_STARTED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "No MFA enrollment is in progress for this account.";
    };
    readonly AUTH_PASSWORD_INCORRECT: {
        readonly code: "UNAUTHENTICATED";
        readonly status: 401;
        readonly en: "The password is incorrect.";
    };
    readonly AUTH_USER_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "User not found.";
    };
    readonly AUTH_SESSION_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Session not found.";
    };
    readonly AUTH_REQUIRED: {
        readonly code: "UNAUTHENTICATED";
        readonly status: 401;
        readonly en: "Authentication is required.";
    };
    readonly AUTH_TOKEN_MISSING: {
        readonly code: "UNAUTHENTICATED";
        readonly status: 401;
        readonly en: "A Bearer access token is required for this route.";
    };
    readonly AUTH_TOKEN_INVALID: {
        readonly code: "UNAUTHENTICATED";
        readonly status: 401;
        readonly en: "The access token is invalid or expired.";
    };
    readonly SESSION_NOT_ACTIVE: {
        readonly code: "SESSION_REVOKED";
        readonly status: 401;
        readonly en: "This session is no longer active.";
    };
    readonly SESSION_SUPERSEDED: {
        readonly code: "SESSION_REVOKED";
        readonly status: 401;
        readonly en: "This account signed in somewhere else, so this session was ended.";
    };
    readonly SESSION_EXPIRED: {
        readonly code: "SESSION_REVOKED";
        readonly status: 401;
        readonly en: "This session has expired.";
    };
    readonly SESSION_SIGNED_OUT: {
        readonly code: "SESSION_REVOKED";
        readonly status: 401;
        readonly en: "This session has been signed out.";
    };
    readonly SESSION_VERIFY_FAILED: {
        readonly code: "SESSION_REVOKED";
        readonly status: 401;
        readonly en: "Could not verify session status.";
    };
    readonly TENANCY_SCOPE_REQUIRED: {
        readonly code: "COMPANY_REQUIRED";
        readonly status: 403;
        readonly en: "This request has no tenancy scope.";
    };
    readonly TENANCY_COMPANY_REQUIRED: {
        readonly code: "COMPANY_REQUIRED";
        readonly status: 403;
        readonly en: "An active company is required for this route.";
    };
    readonly TENANCY_COMPANY_FORBIDDEN: {
        readonly code: "COMPANY_FORBIDDEN";
        readonly status: 403;
        readonly en: "You do not have access to this company.";
    };
    readonly TENANCY_PATH_COMPANY_MISMATCH: {
        readonly code: "COMPANY_FORBIDDEN";
        readonly status: 403;
        readonly en: "You do not have access to this company.";
    };
    readonly TENANCY_COMPANY_CREATE_FORBIDDEN: {
        readonly code: "FORBIDDEN";
        readonly status: 403;
        readonly en: "You do not have permission to create a company.";
    };
    readonly TENANCY_COMPANY_OTHER_PARTNER: {
        readonly code: "FORBIDDEN";
        readonly status: 403;
        readonly en: "Cannot create a company under a different partner.";
    };
    readonly TENANCY_PARTNER_CREATE_FORBIDDEN: {
        readonly code: "FORBIDDEN";
        readonly status: 403;
        readonly en: "Only a platform administrator may create a partner.";
    };
    readonly TENANCY_PARTNER_EDIT_FORBIDDEN: {
        readonly code: "FORBIDDEN";
        readonly status: 403;
        readonly en: "You do not have permission to edit this partner.";
    };
    readonly TENANCY_CA_FIRM_CREATE_FORBIDDEN: {
        readonly code: "FORBIDDEN";
        readonly status: 403;
        readonly en: "You do not have permission to create a CA firm.";
    };
    readonly TENANCY_CA_FIRM_OTHER_PARTNER: {
        readonly code: "FORBIDDEN";
        readonly status: 403;
        readonly en: "Cannot create a CA firm under a different partner.";
    };
    readonly TENANCY_CA_FIRM_EDIT_FORBIDDEN: {
        readonly code: "FORBIDDEN";
        readonly status: 403;
        readonly en: "You do not have permission to edit this CA firm.";
    };
    readonly TENANCY_PARTNER_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Partner not found.";
    };
    readonly TENANCY_CA_FIRM_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "CA firm not found.";
    };
    readonly TENANCY_MEMBERSHIP_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Membership not found.";
    };
    readonly TENANCY_ENGAGEMENT_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Engagement not found.";
    };
    readonly TENANCY_SCOPE_CONFLICT: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "X-Scope and X-Company-Id cannot be sent together.";
    };
    readonly TENANCY_SCOPE_HEADER_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "X-Scope must be \"platform\", \"partner:<id>\" or \"ca_firm:<id>\".";
    };
    readonly TENANCY_SCOPE_FORBIDDEN: {
        readonly code: "FORBIDDEN";
        readonly status: 403;
        readonly en: "You do not hold a role in the requested scope.";
    };
    readonly TENANCY_PATH_SCOPE_MISMATCH: {
        readonly code: "FORBIDDEN";
        readonly status: 403;
        readonly en: "The path does not match the scope you are acting in.";
    };
    readonly TENANCY_ACCESS_CLIENT_ONLY: {
        readonly code: "FORBIDDEN";
        readonly status: 403;
        readonly en: "Only the client company can view or change who has access to its books.";
    };
    readonly TENANCY_ENGAGEMENT_LINK_FORBIDDEN: {
        readonly code: "FORBIDDEN";
        readonly status: 403;
        readonly en: "Only a partner or the platform can link an existing company to a CA firm.";
    };
    readonly TENANCY_CA_FIRM_NO_PARTNER: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This CA firm has no partner, so it cannot create client companies.";
    };
    readonly TENANCY_ENGAGEMENT_EXISTS: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This CA firm is already engaged on this company.";
    };
    readonly TENANCY_ENGAGEMENT_REVOKED_BY_CLIENT: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "The client revoked this engagement. Only the client can restore it.";
    };
    readonly TENANCY_ENGAGEMENT_NOT_ACTIVE: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This engagement is not active.";
    };
    readonly TENANCY_ENGAGEMENT_NOT_REVOKED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This engagement was not revoked by the client.";
    };
    readonly TENANCY_STAFF_NOT_FIRM_MEMBER: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "Some of the selected users are not members of this CA firm.";
    };
    readonly TENANCY_MANAGING_FIRM_NOT_ENGAGED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "The managing CA firm must have an active engagement on this company.";
    };
    readonly RBAC_ROUTE_UNDECLARED: {
        readonly code: "FORBIDDEN";
        readonly status: 403;
        readonly en: "This route declares no required permission and is denied by default.";
    };
    readonly RBAC_PERMISSION_UNKNOWN: {
        readonly code: "FORBIDDEN";
        readonly status: 403;
        readonly en: "\"{{permission}}\" is not a recognised permission key.";
    };
    readonly RBAC_PERMISSION_MISSING: {
        readonly code: "FORBIDDEN";
        readonly status: 403;
        readonly en: "Missing required permission \"{{permission}}\".";
    };
    readonly RBAC_ACTOR_REQUIRED: {
        readonly code: "FORBIDDEN";
        readonly status: 403;
        readonly en: "An authenticated actor is required to assign roles.";
    };
    readonly RBAC_AUTHORITY_MISSING: {
        readonly code: "FORBIDDEN";
        readonly status: 403;
        readonly en: "You need the \"{{key}}\" permission in this scope to do that.";
    };
    readonly RBAC_ROLE_EXCEEDS_GRANTOR: {
        readonly code: "FORBIDDEN";
        readonly status: 403;
        readonly en: "You cannot manage the \"{{role}}\" role because it includes permissions you do not hold in this scope.";
    };
    readonly RBAC_LAST_ADMINISTRATOR: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This scope must keep at least one user who can manage users.";
    };
    readonly RBAC_VIEW_SCOPE_NOT_HELD: {
        readonly code: "FORBIDDEN";
        readonly status: 403;
        readonly en: "You cannot view permissions for a scope you do not hold yourself.";
    };
    readonly RBAC_ROLE_SCOPE_MISMATCH: {
        readonly code: "FORBIDDEN";
        readonly status: 403;
        readonly en: "Role \"{{role}}\" is scoped to \"{{roleScope}}\" and cannot be assigned at \"{{requestedScope}}\" scope.";
    };
    readonly RBAC_ROLE_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Role not found.";
    };
    readonly RBAC_ASSIGNMENT_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Role assignment not found.";
    };
    readonly RBAC_SYSTEM_ROLE_NOT_EDITABLE: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "System role \"{{role}}\" is clonable but not editable.";
    };
    readonly RBAC_ROLE_ALREADY_ASSIGNED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This role is already assigned to the user in this scope.";
    };
    readonly USERS_MEMBER_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Member not found.";
    };
    readonly USERS_MANAGED_BY_CLIENT: {
        readonly code: "FORBIDDEN";
        readonly status: 403;
        readonly en: "This company's users are managed by the company itself.";
    };
    readonly USERS_CANNOT_DEACTIVATE_SELF: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "You cannot deactivate yourself.";
    };
    readonly USERS_MEMBER_ALREADY_DEACTIVATED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This member is already deactivated.";
    };
    readonly USERS_MEMBER_NOT_DEACTIVATED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This member is not deactivated.";
    };
    readonly USERS_ROLE_NOT_ASSIGNABLE: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "One or more of these roles cannot be assigned here.";
    };
    readonly USERS_ALREADY_MEMBER: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This person is already a member here.";
    };
    readonly USERS_INVITATION_PENDING: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "An invitation to this e-mail address is already pending. You can resend it.";
    };
    readonly USERS_INVITATION_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Invitation not found.";
    };
    readonly USERS_INVITATION_NOT_PENDING: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This invitation is no longer pending.";
    };
    readonly USERS_INVITATION_SEND_LIMIT: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This invitation has been sent the maximum number of times ({{max}}).";
    };
    readonly USERS_INVITATION_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "This invitation link is not valid. It may have expired or already been used.";
    };
    readonly USERS_INVITATION_STALE: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This invitation can no longer be accepted because the person who sent it no longer has the authority to grant these roles. Ask for a new invitation.";
    };
    readonly USERS_INVITATION_SCOPE_INACTIVE: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "The company or firm that invited you is not active.";
    };
    readonly USERS_INVITATION_RATE_LIMITED: {
        readonly code: "RATE_LIMITED";
        readonly status: 429;
        readonly en: "Too many attempts. Please wait a moment and try again.";
    };
    readonly PARSER_UNREACHABLE: {
        readonly code: "PARSER_UNAVAILABLE";
        readonly status: 503;
        readonly en: "The statement reader could not be reached.";
    };
    readonly PARSER_BAD_RESPONSE: {
        readonly code: "PARSER_UNAVAILABLE";
        readonly status: 503;
        readonly en: "The statement reader returned an unexpected response.";
    };
    readonly PARSER_CONTRACT_MISMATCH: {
        readonly code: "PARSER_UNAVAILABLE";
        readonly status: 502;
        readonly en: "The statement reader returned data that did not match the expected format.";
    };
    readonly MASTERS_LEDGER_GROUP_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Ledger group not found.";
    };
    readonly MASTERS_LEDGER_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Ledger not found.";
    };
    readonly MASTERS_PARTY_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Party not found.";
    };
    readonly MASTERS_ITEM_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Item not found.";
    };
    readonly MASTERS_HSN_CODE_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "HSN/SAC code not found.";
    };
    readonly MASTERS_TAX_RATE_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Tax rate not found.";
    };
    readonly MASTERS_BANK_ACCOUNT_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Bank account not found.";
    };
    readonly MASTERS_EXPENSE_CATEGORY_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Expense category not found.";
    };
    readonly MASTERS_LEDGER_GROUP_NAME_TAKEN: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "A ledger group with this name already exists.";
    };
    readonly MASTERS_LEDGER_NAME_OR_CODE_TAKEN: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "A ledger with this name or code already exists.";
    };
    readonly MASTERS_PARTY_NAME_TAKEN: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "A party with this name already exists.";
    };
    readonly MASTERS_PARTY_LEDGER_NAME_TAKEN: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "A ledger with this name already exists — choose a different party name or rename the existing ledger first.";
    };
    readonly MASTERS_ITEM_NAME_OR_CODE_TAKEN: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "An item with this name or code already exists.";
    };
    readonly MASTERS_BANK_ACCOUNT_TAKEN: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "A bank account with this account number and IFSC already exists.";
    };
    readonly MASTERS_BANK_ACCOUNT_LEDGER_NAME_TAKEN: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "A ledger with this name already exists — choose a different display name or rename the existing ledger first.";
    };
    readonly MASTERS_TAX_RATE_NAME_TAKEN: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "A tax rate with this name already exists.";
    };
    readonly MASTERS_HSN_CODE_TAKEN: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This code already exists in the HSN/SAC library.";
    };
    readonly MASTERS_EXPENSE_CATEGORY_NAME_TAKEN: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "An expense category with this name already exists.";
    };
    readonly MASTERS_EXPENSE_CATEGORY_LEDGER_NAME_TAKEN: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "A ledger with this name already exists — choose a different category name, or pass an existing ledgerId.";
    };
    readonly MASTERS_LEDGER_GROUP_SELF_PARENT: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "A ledger group cannot be its own parent.";
    };
    readonly MASTERS_LEDGER_GROUP_CYCLE: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "This parent chain would form a cycle.";
    };
    readonly MASTERS_LEDGER_GROUP_NATURE_MISMATCH: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "A child group's nature must equal its parent's ({{parentNature}}).";
    };
    readonly MASTERS_LEDGER_GROUP_NATURE_LOCKED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "Nature is immutable on a ledger group that has ledgers or child groups.";
    };
    readonly MASTERS_LEDGER_GROUP_SYSTEM_NATURE_LOCKED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "The nature of a system ledger group cannot be changed.";
    };
    readonly MASTERS_LEDGER_GROUP_SYSTEM_PARENT_LOCKED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "The parent of a system ledger group cannot be changed.";
    };
    readonly MASTERS_LEDGER_GROUP_SYSTEM_DEACTIVATE: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "A system ledger group cannot be deactivated.";
    };
    readonly MASTERS_LEDGER_GROUP_HAS_ACTIVE_CHILDREN: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This ledger group has active child groups or active ledgers.";
    };
    readonly MASTERS_LEDGER_GROUP_PARENT_INACTIVE: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "The parent ledger group is inactive.";
    };
    readonly MASTERS_LEDGER_GROUP_CHAIN_TOO_DEEP: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "Parent chain exceeds the maximum depth ({{max}}) and is treated as corrupt.";
    };
    readonly MASTERS_LEDGER_NATURE_MISMATCH: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "Cannot move a ledger to a group with a different nature.";
    };
    readonly MASTERS_LEDGER_NON_CASH_NOT_EXPENSE: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "Only a ledger under an expense group can be marked as a non-cash expense.";
    };
    readonly MASTERS_LEDGER_GROUP_INACTIVE: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "The ledger group is inactive.";
    };
    readonly MASTERS_LEDGER_IS_CONTROL_LEDGER: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This ledger is the control ledger of an active party, bank account or expense category.";
    };
    readonly MASTERS_PARTY_GSTIN_STATE_MISMATCH: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "The GSTIN's state code prefix must match stateCode.";
    };
    readonly MASTERS_PARTY_CONTROL_LEDGER_INACTIVE: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "The party's control ledger is inactive.";
    };
    readonly MASTERS_PARTY_NO_CONTROL_LEDGER: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This party has no control ledger — its opening balance cannot be updated.";
    };
    readonly MASTERS_ITEM_HSN_REQUIRED: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "hsnCode is required for a goods item.";
    };
    readonly MASTERS_ITEM_HSN_NOT_ALLOWED: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "hsnCode is not accepted for a service item.";
    };
    readonly MASTERS_ITEM_TAX_RATE_INACTIVE: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "The item's tax rate is inactive.";
    };
    readonly MASTERS_HSN_LENGTH_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "An HSN code must be 4, 6 or 8 digits.";
    };
    readonly MASTERS_SAC_LENGTH_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "A SAC code must be exactly 6 digits.";
    };
    readonly MASTERS_HSN_TAX_RATE_INACTIVE: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "The linked tax rate is inactive.";
    };
    readonly MASTERS_TAX_RATE_IN_USE: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This tax rate is referenced by an active item or HSN/SAC code.";
    };
    readonly MASTERS_BANK_ACCOUNT_CONTROL_LEDGER_INACTIVE: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "The bank account's control ledger is inactive.";
    };
    readonly MASTERS_EXPENSE_CATEGORY_LEDGER_INACTIVE: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "The expense category's ledger is inactive.";
    };
    readonly STATEMENT_UPLOAD_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Statement upload not found.";
    };
    readonly STATEMENT_UPLOAD_PROCESSING: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This upload is still being processed. Try again in a moment.";
    };
    readonly STATEMENT_UPLOAD_DISCARDED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This upload is already discarded.";
    };
    readonly STATEMENT_UPLOAD_NOT_FAILED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "Only a failed upload can be retried.";
    };
    readonly STATEMENT_UPLOAD_NOT_AWAITING_MAPPING: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This upload is not waiting for a column mapping.";
    };
    readonly STATEMENT_UPLOAD_HAS_ASSIGNED_TXNS: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "Remove its {{count}} transactions from their parties first.";
    };
    readonly STATEMENT_PASSWORD_PDF_ONLY: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "A password can only be sent with a PDF.";
    };
    readonly STATEMENT_MAPPING_SPREADSHEET_ONLY: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "Column mapping applies to spreadsheets and CSV files only.";
    };
    readonly STATEMENT_BANK_ACCOUNT_INACTIVE: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This bank account is inactive.";
    };
    readonly STATEMENT_CALLER_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Caller not found.";
    };
    readonly STATEMENT_UPLOAD_MULTIPART_REQUIRED: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "Send the statement as multipart/form-data with a \"file\" part.";
    };
    readonly STATEMENT_UPLOAD_FIELDS_AFTER_FILE: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "Send bankAccountId and password before the file.";
    };
    readonly STATEMENT_UPLOAD_FILE_COUNT_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "Send exactly one file, in the \"file\" part.";
    };
    readonly STATEMENT_UPLOAD_MULTIPART_MALFORMED: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "The multipart request was malformed.";
    };
    readonly STATEMENT_UPLOAD_FILE_REQUIRED: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "A statement file is required.";
    };
    readonly STATEMENT_UPLOAD_FILE_TOO_LARGE: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "The file is larger than {{maxMb}} MB.";
    };
    readonly STATEMENT_UPLOAD_FILE_EMPTY: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "The file is empty.";
    };
    readonly STATEMENT_UPLOAD_FILE_TYPE_UNSUPPORTED: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "Unsupported file type. Upload a PDF, XLSX, XLS or CSV statement.";
    };
    readonly STATEMENT_UPLOAD_FILE_CONTENT_MISMATCH: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "The file's content does not look like a .{{fileType}} file.";
    };
    readonly STATEMENT_UPLOAD_ALREADY_UPLOADED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This statement was already uploaded[[ on {{uploadedOn}}]].";
    };
    readonly STATEMENT_DATE_RANGE_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "dateFrom must not be after dateTo.";
    };
    readonly STATEMENT_EXPORT_TOO_MANY_ROWS: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "Too many rows ({{count}}) — narrow the date range.";
    };
    readonly STATEMENT_MASTERS_CREATE_FORBIDDEN: {
        readonly code: "FORBIDDEN";
        readonly status: 403;
        readonly en: "Adding a party to Masters needs the {{permission}} permission — ask an administrator, or link an existing party.";
    };
    readonly STATEMENT_PARTY_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Statement party not found.";
    };
    readonly STATEMENT_TARGET_PARTY_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Target statement party not found.";
    };
    readonly STATEMENT_MASTERS_PARTY_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Masters party not found.";
    };
    readonly STATEMENT_PARTY_MERGED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This party was merged into another party.";
    };
    readonly STATEMENT_PARTY_MERGED_READONLY: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This party was merged into another party and can no longer be edited.";
    };
    readonly STATEMENT_PARTY_MERGED_EXPORT: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This party was merged into another party. Export the party it was merged into.";
    };
    readonly STATEMENT_PARTY_MERGE_SELF: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "A party cannot be merged into itself.";
    };
    readonly STATEMENT_PARTY_ALREADY_MERGED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "A party that was already merged cannot be merged again.";
    };
    readonly STATEMENT_PARTY_MERGE_LINK_CONFLICT: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "These two parties are linked to different Masters parties, so they cannot be merged.";
    };
    readonly STATEMENT_PARTY_NAME_TAKEN: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "A party with this name already exists[[: {{existingName}}]].";
    };
    readonly STATEMENT_PARTY_NAME_NO_LETTER: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "Name must contain at least one letter.";
    };
    readonly STATEMENT_PARTY_NAME_ONLY_SUFFIXES: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "'{{name}}' has no distinguishing name once company suffixes are removed — add the party's actual name.";
    };
    readonly STATEMENT_PARTY_ALREADY_LINKED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This party is already linked to a {{kind}}. Unlink it first.";
    };
    readonly STATEMENT_PARTY_LINK_CHOICE_NOT_ALLOWED: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "This party is already linked to {{mastersPartyName}} in Masters.";
    };
    readonly STATEMENT_MASTERS_PARTY_ALREADY_LINKED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "[[{{mastersPartyName}}||That Masters party]] is already linked to another statement party.";
    };
    readonly STATEMENT_MASTERS_PARTY_LINKED_ELSEWHERE: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "{{mastersPartyName}} is already linked to statement party {{statementPartyName}} — merge the two statement parties instead.";
    };
    readonly STATEMENT_MASTERS_PARTY_INACTIVE: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "{{mastersPartyName}} is inactive in Masters — reactivate it there or link a different party.";
    };
    readonly STATEMENT_MASTERS_PARTY_REQUIRED: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "Choose an existing Masters party or add this one to Masters.";
    };
    readonly STATEMENT_MASTERS_NAME_EXISTS: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "{{name}} already exists in Masters — link to it instead.";
    };
    readonly STATEMENT_MASTERS_NAME_CONFLICT: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "A Masters party or ledger named '{{name}}' already exists — rename this statement party, or link to an existing Masters party.";
    };
    readonly STATEMENT_TXN_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Transaction not found.";
    };
    readonly STATEMENT_TXN_IS_DUPLICATE: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This transaction is flagged as a duplicate. Clear the flag first.";
    };
    readonly STATEMENT_TXN_NOT_DUPLICATE: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This transaction is not flagged as a duplicate.";
    };
    readonly STATEMENT_TXNS_DUPLICATE_SELECTED: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "Duplicate rows cannot be selected for assignment.";
    };
    readonly STATEMENT_TXNS_CHANGED_ASSIGN: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "Some transactions changed while assigning. Refresh and try again.";
    };
    readonly STATEMENT_TXNS_CHANGED_UNASSIGN: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "Some transactions changed while unassigning. Refresh and try again.";
    };
    readonly STATEMENT_TXNS_ALREADY_ASSIGNED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "{{count}} of the selected transactions are already assigned or are duplicates; refresh and try again.";
    };
    readonly STATEMENT_TXNS_NOT_ASSIGNED_TO_PARTY: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "{{count}} of the selected transactions are not assigned to this party; refresh and try again.";
    };
    readonly STATEMENT_TXNS_MISSING: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "{{count}} of the selected transactions no longer exist.";
    };
    readonly STATEMENT_SELECTION_CHANGED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "The matching transactions changed[[ ({{changed}})||]]. Refresh and try again.";
    };
    readonly STATEMENT_SELECTION_CHANGED_OVER_CAP: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "The matching transactions changed (expected {{expected}}, found more than {{max}}). Refresh and try again.";
    };
    readonly ACCOUNTING_UNBALANCED: {
        readonly code: "UNBALANCED_VOUCHER";
        readonly status: 422;
        readonly en: "The voucher does not balance: debits {{totalDebit}}, credits {{totalCredit}}.";
    };
    readonly ACCOUNTING_LINES_TOO_FEW: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "A voucher needs at least {{min}} lines.";
    };
    readonly ACCOUNTING_LINES_TOO_MANY: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "A voucher can have at most {{max}} lines.";
    };
    readonly ACCOUNTING_LINE_SIDE_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "Each line must have either a debit or a credit, not both and not neither.";
    };
    readonly ACCOUNTING_LEDGER_NOT_FOUND: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "A ledger on this voucher does not exist in this company.";
    };
    readonly ACCOUNTING_LEDGER_INACTIVE: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "A ledger on this voucher (or its group) is inactive.";
    };
    readonly ACCOUNTING_TYPE_RULE_VIOLATED: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "This {{type}} voucher breaks its type rule ({{rule}}).";
    };
    readonly ACCOUNTING_TYPE_NOT_MANUAL: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "A {{type}} voucher can only be created by its own module, not entered manually.";
    };
    readonly ACCOUNTING_PERIOD_LOCKED: {
        readonly code: "PERIOD_LOCKED";
        readonly status: 409;
        readonly en: "The books are locked through {{lockedThrough}}.";
    };
    readonly ACCOUNTING_BEFORE_BOOKS_START: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The date is before the books start date ({{booksStartDate}}).";
    };
    readonly ACCOUNTING_DATE_TOO_FAR_AHEAD: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The date is too far in the future (latest allowed: {{maxDate}}).";
    };
    readonly ACCOUNTING_FY_CLOSED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "Financial year {{label}} is closed.";
    };
    readonly ACCOUNTING_FY_CHANGE_ON_EDIT: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "An edit cannot move a voucher into another financial year.";
    };
    readonly ACCOUNTING_VOUCHER_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Voucher not found.";
    };
    readonly ACCOUNTING_VOUCHER_STATE_INVALID: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "A {{status}} voucher cannot be {{action}}.";
    };
    readonly ACCOUNTING_VERSION_CONFLICT: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "The voucher was changed by someone else (expected version {{expected}}, current {{current}}). Refresh and try again.";
    };
    readonly ACCOUNTING_VOUCHER_OWNED_BY_SOURCE: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This voucher belongs to the {{module}} module and can only be changed there.";
    };
    readonly ACCOUNTING_SOURCE_ALREADY_POSTED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "A voucher for this source document is already posted.";
    };
    readonly ACCOUNTING_ALREADY_REVERSED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This voucher has already been reversed.";
    };
    readonly ACCOUNTING_IDEMPOTENCY_MISMATCH: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This idempotency key was already used with different content.";
    };
    readonly ACCOUNTING_BOOKS_START_LOCKED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "The books start date cannot change once a voucher has been posted.";
    };
    readonly ACCOUNTING_LOCK_IN_FUTURE: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The lock date cannot be in the future.";
    };
    readonly ACCOUNTING_LOCK_CHANGED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "The period lock was changed by someone else[[ (now {{current}})]]. Refresh and try again.";
    };
    readonly ACCOUNTING_IMMUTABLE: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This accounting record cannot be changed.";
    };
    readonly ACCOUNTING_VOUCHER_REVERSED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This voucher has been reversed, so it can no longer be edited or voided.";
    };
    readonly ACCOUNTING_RANGE_SPANS_FY: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "This report must stay inside one financial year ({{fyLabel}}).";
    };
    readonly ACCOUNTING_RANGE_TOO_LONG: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "The date range is too long (at most {{maxDays}} days).";
    };
    readonly ACCOUNTING_RANGE_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "The date range is not valid.";
    };
    readonly ACCOUNTING_IDEMPOTENCY_KEY_REQUIRED: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "This request needs an Idempotency-Key header (8 to 100 characters).";
    };
    readonly COMPANY_PROFILE_GSTIN_STATE_MISMATCH: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The GSTIN's state code prefix must match the state.";
    };
    readonly COMPANY_PROFILE_GSTIN_PAN_MISMATCH: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The PAN inside the GSTIN does not match the PAN.";
    };
    readonly COMPANY_LOGO_TYPE_UNSUPPORTED: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 415;
        readonly en: "The logo must be a PNG, JPEG or WebP image.";
    };
    readonly COMPANY_LOGO_TOO_LARGE: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 413;
        readonly en: "The logo is larger than {{maxBytes}} bytes.";
    };
    readonly COMPANY_LOGO_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "This company has no logo.";
    };
    readonly ACCOUNTING_FY_START_LOCKED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "The financial year start month cannot change once a financial year exists.";
    };
    readonly STATEMENT_POST_TOO_MANY: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "A request can post or unpost at most {{max}} transactions. Narrow the selection.";
    };
    readonly STATEMENT_POST_NOTHING_ELIGIBLE: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "None of the selected transactions can be posted.";
    };
    readonly STATEMENT_POST_NOT_CONFIRMED: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "Posting needs explicit confirmation.";
    };
    readonly STATEMENT_TXN_POSTED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This transaction is posted to the books. Unpost it first.";
    };
    readonly STATEMENT_UPLOAD_HAS_POSTED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "{{count}} of its transactions are posted to the books. Unpost them first.";
    };
    readonly STATEMENT_PARTY_HAS_POSTED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "{{count}} of this party's transactions are posted to the books. Unpost them first.";
    };
    readonly STATEMENT_POST_ROW_FAILED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "Transaction {{txnId}} could not be posted ({{reason}}). Nothing was posted.";
    };
    readonly STATEMENT_SETTLE_LEDGER_NOT_ALLOWED: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "This ledger can't be used to settle a statement party (reason: {{why}}).";
    };
    readonly NUMBERING_SERIES_KEY_UNKNOWN: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "There is no number series called {{seriesKey}}.";
    };
    readonly NUMBERING_SERIES_IN_USE: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This series has already issued numbers this year (last: {{lastNumber}}). Change the template to apply from the next financial year.";
    };
    readonly NUMBERING_PREFIX_TAKEN: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "Another number series already uses this prefix. Choose a different one.";
    };
    readonly NUMBERING_NUMBER_TOO_LONG: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "Document numbers in this series could reach {{length}} characters. The limit is {{max}}.";
    };
    readonly NUMBERING_FY_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Financial year not found.";
    };
    readonly NUMBERING_FY_CLOSED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "Financial year {{label}} is closed.";
    };
    readonly SETTINGS_VERSION_CONFLICT: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "The settings were changed by someone else (now version {{current}}). Refresh and try again.";
    };
    readonly SETTINGS_ROUND_OFF_LEDGER_REQUIRED: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "Choose the ledger that round-off amounts post to, or switch rounding off.";
    };
    readonly SETTINGS_ROUND_OFF_LEDGER_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "This ledger cannot be used for round-off. It must be an active ledger that is not a party or tax ledger.";
    };
    readonly SETTINGS_BANK_ACCOUNT_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "This bank account is not available. Choose an active bank account of this company.";
    };
    readonly SETTINGS_DOCUMENT_TYPE_UNKNOWN: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "There is no document type called {{documentType}}.";
    };
    readonly SETTINGS_DOCUMENT_TYPE_NOT_REVIEWABLE: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "The document type {{documentType}} cannot have its own review policy.";
    };
    readonly SETTINGS_FEATURE_UNKNOWN: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "There is no feature called {{feature}}.";
    };
    readonly SETTINGS_FEATURE_UNAVAILABLE: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "The feature {{feature}} is not available yet.";
    };
    readonly REVIEW_TYPE_UNKNOWN: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "There is no document type called {{documentType}}.";
    };
    readonly REVIEW_TYPE_NOT_REVIEWABLE: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "The document type {{documentType}} cannot be submitted for review.";
    };
    readonly REVIEW_ITEM_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Review item not found.";
    };
    readonly REVIEW_DOCUMENT_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Document not found.";
    };
    readonly REVIEW_VERSION_CONFLICT: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This item changed since you opened it (now version {{current}}, you had {{expected}}). Refresh and review it again.";
    };
    readonly REVIEW_DOCUMENT_VERSION_CONFLICT: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "The document changed since you last saw it (now version {{current}}, you had {{expected}}). Refresh and try again.";
    };
    readonly REVIEW_STATE_INVALID: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This cannot be done while the item is {{state}} (action: {{action}}).";
    };
    readonly REVIEW_NOT_CONFIRMED: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "Confirm the approval to continue.";
    };
    readonly REVIEW_COMMENT_REQUIRED: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "Add a comment explaining what to fix.";
    };
    readonly REVIEW_SELF_APPROVAL_FORBIDDEN: {
        readonly code: "FORBIDDEN";
        readonly status: 403;
        readonly en: "You cannot review a document you submitted.";
    };
    readonly REVIEW_NOT_REVIEWER: {
        readonly code: "FORBIDDEN";
        readonly status: 403;
        readonly en: "You are not a reviewer of this item (routed: {{route}}).";
    };
    readonly REVIEW_WITHDRAW_NOT_SUBMITTER: {
        readonly code: "FORBIDDEN";
        readonly status: 403;
        readonly en: "Only the person who submitted this can withdraw it.";
    };
    readonly REVIEW_WITHDRAW_REVIEW_STARTED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "A reviewer has already started on this, so it can no longer be withdrawn.";
    };
    readonly REVIEW_SUBMIT_BLOCKED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This cannot be submitted yet ({{reason}}).";
    };
    readonly REVIEW_APPROVAL_BLOCKED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This cannot be approved ({{reason}}). Nothing was posted.";
    };
    readonly REVIEW_DOCUMENT_LOCKED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This document is under review ({{state}}) and cannot be changed.";
    };
    readonly REVIEW_DOCUMENT_FINAL: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This document is {{state}} and cannot be changed through review.";
    };
    readonly REVIEW_SUBMISSION_REQUIRED: {
        readonly code: "FORBIDDEN";
        readonly status: 403;
        readonly en: "This company reviews entries before they post ({{policy}} review). Submit it for review instead of posting.";
    };
    readonly REVIEW_PRACTICE_CONTROLLED: {
        readonly code: "FORBIDDEN";
        readonly status: 403;
        readonly en: "This is controlled by your accounting firm while it reviews your books.";
    };
    readonly REVIEW_USE_REVIEW_ACTION: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This document is in review. Use the review actions to approve or discard it.";
    };
    readonly REVIEW_ADMISSION_NOT_ALLOWED: {
        readonly code: "FORBIDDEN";
        readonly status: 403;
        readonly en: "Only the company and its accounting firm can use the review pipeline.";
    };
    readonly REVIEW_COMMENT_INTERNAL_NOT_ALLOWED: {
        readonly code: "FORBIDDEN";
        readonly status: 403;
        readonly en: "Internal notes are only for the accounting firm.";
    };
    readonly REVIEW_COMMENT_PARENT_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "You can only reply to a comment on this item, and not to a reply.";
    };
    readonly REVIEW_BULK_SELECTION_CHANGED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "The selection changed since you confirmed it ({{changed}}). Nothing was approved. Review the list again.";
    };
    readonly REVIEW_BULK_TOO_MANY: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "Approve at most {{max}} documents at a time.";
    };
    readonly REVIEW_BULK_HAS_WARNINGS: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "Skipped: this document has warnings ({{codes}}). Review and approve it on its own.";
    };
    readonly REVIEW_IDEMPOTENCY_MISMATCH: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This request key was already used for a different request.";
    };
    readonly REVIEW_IDEMPOTENCY_KEY_REQUIRED: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "An Idempotency-Key header is required for this request.";
    };
    readonly REVIEW_CURSOR_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "This page link is not valid for the current filters. Reload the list.";
    };
    readonly REVIEW_FIRM_SETTINGS_VERSION_CONFLICT: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "These settings changed since you opened them (now version {{current}}). Refresh and try again.";
    };
    readonly INVENTORY_DISABLED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "Inventory is turned off for this company.";
    };
    readonly INVENTORY_MULTI_GODOWN_DISABLED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "Multiple godowns are turned off for this company.";
    };
    readonly INVENTORY_ITEM_NOT_STOCKABLE: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "[[\"{{item}}\"||This item]] is not an active goods item, so it cannot hold stock.";
    };
    readonly INVENTORY_GODOWN_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Godown not found.";
    };
    readonly INVENTORY_GODOWN_INACTIVE: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "[[The godown \"{{godown}}\"||This godown]] is inactive.";
    };
    readonly INVENTORY_GODOWN_DEFAULT_LOCKED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "The default godown cannot be deactivated. Make another godown the default first.";
    };
    readonly INVENTORY_GODOWN_HAS_STOCK: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This godown still holds stock. Move it out before deactivating.";
    };
    readonly INVENTORY_GODOWN_NAME_OR_CODE_TAKEN: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "A godown with this name or code already exists.";
    };
    readonly INVENTORY_ITEM_HAS_MOVEMENTS: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This item has stock movements, so it cannot become a service.";
    };
    readonly INVENTORY_ITEM_HAS_STOCK: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This item still has stock on hand. Bring it to zero before deactivating.";
    };
    readonly INVENTORY_VALUE_FIELD_FORBIDDEN: {
        readonly code: "FORBIDDEN";
        readonly status: 403;
        readonly en: "You are not allowed to set cost or value fields.";
    };
    readonly INVENTORY_SAME_GODOWN: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "A transfer needs two different godowns.";
    };
    readonly INVENTORY_DOCUMENT_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Stock document not found.";
    };
    readonly INVENTORY_DOCUMENT_STATE_INVALID: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This stock document is {{status}}, so it cannot be {{action}}.";
    };
    readonly INVENTORY_VERSION_CONFLICT: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This stock document changed since you opened it (now version {{current}}). Refresh and try again.";
    };
    readonly INVENTORY_METHOD_LOCKED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "The valuation method for this year cannot be changed ({{reason}}).";
    };
    readonly INVENTORY_LINE_DUPLICATE: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The same item appears on more than one line.";
    };
    readonly SALES_DOCUMENT_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Sales document not found.";
    };
    readonly SALES_DOCUMENT_STATE_INVALID: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This sales document is {{status}}, so it cannot be {{action}}.";
    };
    readonly SALES_VERSION_CONFLICT: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This sales document changed since you opened it (now version {{current}}). Refresh and try again.";
    };
    readonly SALES_IDEMPOTENCY_MISMATCH: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This idempotency key was already used with different content.";
    };
    readonly SALES_FEATURE_DISABLED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "The \"{{feature}}\" feature is turned off for this company.";
    };
    readonly SALES_CUSTOMER_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The customer is missing, inactive or not a customer.";
    };
    readonly SALES_ITEM_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The item on line {{lineNo}} is missing or inactive.";
    };
    readonly SALES_TAX_RATE_REQUIRED: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "Line {{lineNo}} needs a GST rate.";
    };
    readonly SALES_TAX_RATE_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The GST rate on line {{lineNo}} is missing or inactive.";
    };
    readonly SALES_HSN_REQUIRED: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "Line {{lineNo}} is a goods item and needs an HSN code.";
    };
    readonly SALES_DISCOUNT_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The discount on line {{lineNo}} is not valid.";
    };
    readonly SALES_GODOWN_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The godown on line {{lineNo}} is missing or inactive.";
    };
    readonly SALES_PLACE_OF_SUPPLY_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "\"{{code}}\" is not a valid place of supply.";
    };
    readonly SALES_LEDGER_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The sales ledger must be an active income ledger.";
    };
    readonly SALES_TOTAL_ZERO: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The document total cannot be zero.";
    };
    readonly SALES_COMPANY_GSTIN_REQUIRED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "Add the company GSTIN in company settings before issuing a tax document.";
    };
    readonly SALES_COMPANY_STATE_REQUIRED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "Set the company state in company settings before creating a sales document.";
    };
    readonly SALES_ROUND_OFF_LEDGER_MISSING: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "The round-off ledger is not set up for this company.";
    };
    readonly SALES_CONVERSION_SOURCE_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The source document {{documentId}} cannot be converted.";
    };
    readonly SALES_CONVERSION_TARGET_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "A {{from}} cannot be converted into a {{to}}.";
    };
    readonly SALES_CONVERSION_EXCEEDS_REMAINING: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "Line {{lineNo}} exceeds the remaining quantity ({{remaining}}).";
    };
    readonly SALES_CONVERSION_LINE_MISMATCH: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "Line {{lineNo}} does not match its source line.";
    };
    readonly SALES_DOCUMENT_HAS_DEPENDENTS: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This document has {{count}} dependent {{documentType}} document(s), so it cannot be changed.";
    };
    readonly SALES_CREDIT_NOTE_INVOICE_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The original invoice is missing, not posted or belongs to another customer.";
    };
    readonly SALES_CREDIT_NOTE_EXCEEDS_INVOICE: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "Line {{lineNo}} exceeds what is left to credit on the invoice ({{remaining}}).";
    };
    readonly SALES_CREDIT_NOTE_LINE_MISMATCH: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "Line {{lineNo}} does not match an invoice line.";
    };
    readonly SALES_CREDIT_NOTE_DATE_BEFORE_INVOICE: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The credit note date cannot be before the invoice date.";
    };
    readonly SALES_CREDIT_NOTE_REASON_REQUIRED: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "Give a reason for the credit note before submitting or posting it.";
    };
    readonly SALES_QUOTATION_OUTCOME_INVALID: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "The outcome of this quotation cannot be changed now.";
    };
    readonly SALES_PARTY_HAS_DOCUMENTS: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This party has sales documents, so it cannot become a supplier only.";
    };
    readonly SALES_RECURRING_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Recurring invoice not found.";
    };
    readonly SALES_RECURRING_STATE_INVALID: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This recurring invoice is {{status}}, so it cannot be {{action}}.";
    };
    readonly SALES_RECURRING_SCHEDULE_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The recurring schedule is not valid.";
    };
    readonly SALES_RECURRING_TEMPLATE_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The invoice template is not valid ({{reason}}).";
    };
    readonly SALES_PDF_UNAVAILABLE: {
        readonly code: "PARSER_UNAVAILABLE";
        readonly status: 503;
        readonly en: "The PDF could not be produced right now. If the PDF browser is not installed, run: pnpm --filter @books/backend exec playwright install chromium";
    };
    readonly PURCHASE_DOCUMENT_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Purchase document not found.";
    };
    readonly PURCHASE_DOCUMENT_STATE_INVALID: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This purchase document is {{status}}, so it cannot be {{action}}.";
    };
    readonly PURCHASE_VERSION_CONFLICT: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This purchase document changed since you opened it (now version {{current}}). Refresh and try again.";
    };
    readonly PURCHASE_IDEMPOTENCY_MISMATCH: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This idempotency key was already used with different content.";
    };
    readonly PURCHASE_FEATURE_DISABLED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "The \"{{feature}}\" feature is turned off for this company.";
    };
    readonly PURCHASE_SUPPLIER_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The supplier is missing, inactive or not a supplier.";
    };
    readonly PURCHASE_ITEM_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The item on line {{lineNo}} is missing or inactive.";
    };
    readonly PURCHASE_TAX_RATE_REQUIRED: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "Line {{lineNo}} needs a GST rate.";
    };
    readonly PURCHASE_TAX_RATE_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The GST rate on line {{lineNo}} is missing or inactive.";
    };
    readonly PURCHASE_HSN_REQUIRED: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "Line {{lineNo}} is a goods item and needs an HSN code.";
    };
    readonly PURCHASE_DISCOUNT_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The discount on line {{lineNo}} is not valid.";
    };
    readonly PURCHASE_GODOWN_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The godown on line {{lineNo}} is missing or inactive.";
    };
    readonly PURCHASE_PLACE_OF_SUPPLY_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "\"{{code}}\" is not a valid place of supply.";
    };
    readonly PURCHASE_LEDGER_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The purchase ledger must be an active expense or fixed asset ledger.";
    };
    readonly PURCHASE_TOTAL_ZERO: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The document total cannot be zero.";
    };
    readonly PURCHASE_SUPPLIER_BILL_NUMBER_REQUIRED: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "Enter the supplier bill number before submitting or posting.";
    };
    readonly PURCHASE_SUPPLIER_BILL_DATE_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The supplier bill date cannot be after the bill date.";
    };
    readonly PURCHASE_SUPPLIER_BILL_DUPLICATE: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "Bill {{supplierBillNumber}} from this supplier is already recorded as {{number}}.";
    };
    readonly PURCHASE_RCM_REQUIRES_GSTIN: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "Line {{lineNo}} is reverse charge, which needs a company GSTIN.";
    };
    readonly PURCHASE_ROUND_OFF_LEDGER_MISSING: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "The round-off ledger is not set up for this company.";
    };
    readonly PURCHASE_COMPANY_STATE_REQUIRED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "Set the company state in company settings before creating a purchase document.";
    };
    readonly PURCHASE_CONVERSION_SOURCE_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The source document {{documentId}} cannot be converted.";
    };
    readonly PURCHASE_CONVERSION_EXCEEDS_REMAINING: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "Line {{lineNo}} exceeds the remaining quantity ({{remaining}}).";
    };
    readonly PURCHASE_CONVERSION_LINE_MISMATCH: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "Line {{lineNo}} does not match its source line.";
    };
    readonly PURCHASE_DOCUMENT_HAS_DEPENDENTS: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This document has {{count}} dependent {{documentType}} document(s), so it cannot be changed.";
    };
    readonly PURCHASE_DEBIT_NOTE_BILL_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The original bill is missing, not posted or belongs to another supplier.";
    };
    readonly PURCHASE_DEBIT_NOTE_EXCEEDS_BILL: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "Line {{lineNo}} exceeds what is left to debit on the bill ({{remaining}}).";
    };
    readonly PURCHASE_DEBIT_NOTE_LINE_MISMATCH: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "Line {{lineNo}} does not match a bill line.";
    };
    readonly PURCHASE_DEBIT_NOTE_DATE_BEFORE_BILL: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The debit note date cannot be before the bill date.";
    };
    readonly PURCHASE_DEBIT_NOTE_REASON_REQUIRED: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "Give a reason for the debit note before submitting or posting it.";
    };
    readonly PURCHASE_ATTACHMENT_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Attachment not found.";
    };
    readonly PURCHASE_ATTACHMENT_TYPE_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 415;
        readonly en: "An attachment must be a PDF, JPEG, PNG or WebP file.";
    };
    readonly PURCHASE_ATTACHMENT_TOO_LARGE: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 413;
        readonly en: "The attachment is larger than {{maxBytes}} bytes.";
    };
    readonly PURCHASE_ATTACHMENT_LIMIT: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "A document can have at most {{max}} attachments.";
    };
    readonly PURCHASE_ATTACHMENT_DUPLICATE: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This file is already attached to the document.";
    };
    readonly PURCHASE_ATTACHMENT_LOCKED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "Attachments of this document can no longer be changed.";
    };
    readonly PURCHASE_PARTY_HAS_DOCUMENTS: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This party has purchase documents, so it cannot become a customer only.";
    };
    readonly PURCHASE_PDF_UNAVAILABLE: {
        readonly code: "PARSER_UNAVAILABLE";
        readonly status: 503;
        readonly en: "The PDF could not be produced right now. If the PDF browser is not installed, run: pnpm --filter @books/backend exec playwright install chromium";
    };
    readonly EXPENSE_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Expense not found.";
    };
    readonly EXPENSE_STATE_INVALID: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This expense is {{status}}, so it cannot be {{action}}.";
    };
    readonly EXPENSE_VERSION_CONFLICT: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This expense changed since you opened it (now version {{current}}). Refresh and try again.";
    };
    readonly EXPENSE_IDEMPOTENCY_MISMATCH: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This idempotency key was already used with different content.";
    };
    readonly EXPENSE_FEATURE_DISABLED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "The \"{{feature}}\" feature is turned off for this company.";
    };
    readonly EXPENSE_CATEGORY_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The category on line {{lineNo}} is missing or inactive.";
    };
    readonly EXPENSE_CATEGORY_LEDGER_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The category on line {{lineNo}} has no active expense ledger.";
    };
    readonly EXPENSE_TAX_RATE_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The GST rate on line {{lineNo}} is not valid.";
    };
    readonly EXPENSE_RCM_NEEDS_TAX_RATE: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "Line {{lineNo}} is reverse charge, which needs a GST rate.";
    };
    readonly EXPENSE_PAID_FROM_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "Choose an active cash or bank ledger to pay from.";
    };
    readonly EXPENSE_PARTY_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "Choose an active supplier.";
    };
    readonly EXPENSE_PARTY_REQUIRED: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "An expense on credit needs a supplier.";
    };
    readonly EXPENSE_VENDOR_GSTIN_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The vendor GSTIN is not valid.";
    };
    readonly EXPENSE_VENDOR_STATE_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The vendor state is not valid.";
    };
    readonly EXPENSE_PLACE_OF_SUPPLY_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "\"{{code}}\" is not a valid place of supply.";
    };
    readonly EXPENSE_TOTAL_ZERO: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The expense total must be above zero.";
    };
    readonly EXPENSE_VENDOR_BILL_DATE_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The vendor bill date cannot be after the expense date.";
    };
    readonly EXPENSE_DUE_DATE_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The due date cannot be before the bill date.";
    };
    readonly EXPENSE_VENDOR_BILL_DUPLICATE: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "A posted expense with vendor bill number \"{{number}}\" already exists for this vendor in that financial year.";
    };
    readonly EXPENSE_RCM_REQUIRES_GSTIN: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "Line {{lineNo}} is reverse charge, which needs a company GSTIN.";
    };
    readonly EXPENSE_ROUND_OFF_LEDGER_MISSING: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "The round-off ledger is not set up for this company.";
    };
    readonly EXPENSE_COMPANY_STATE_REQUIRED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "Set the company state in company settings before creating an expense.";
    };
    readonly EXPENSE_PARTY_HAS_DOCUMENTS: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This party has expenses, so it cannot become a customer only.";
    };
    readonly EXPENSE_RECEIPT_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Receipt not found.";
    };
    readonly EXPENSE_RECEIPT_TYPE_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 415;
        readonly en: "A receipt must be a PDF, JPEG, PNG or WebP file.";
    };
    readonly EXPENSE_RECEIPT_TOO_LARGE: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 413;
        readonly en: "The receipt is larger than {{maxBytes}} bytes.";
    };
    readonly EXPENSE_RECEIPT_LIMIT: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "An expense can have at most {{max}} receipts.";
    };
    readonly EXPENSE_RECEIPT_DUPLICATE: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This receipt was already uploaded.";
    };
    readonly EXPENSE_RECEIPT_LOCKED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "Receipts of this expense can no longer be changed.";
    };
    readonly EXPENSE_RECEIPT_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The receipt cannot be linked to this expense.";
    };
    readonly EXPENSE_RECEIPT_STATE_INVALID: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "The receipt is {{status}}, so this action is not possible.";
    };
    readonly EXPENSE_RECURRING_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Recurring expense not found.";
    };
    readonly EXPENSE_RECURRING_STATE_INVALID: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This recurring expense is {{status}}, so this action is not possible.";
    };
    readonly EXPENSE_RECURRING_TEMPLATE_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The expense template is not valid ({{reason}}).";
    };
    readonly EXPENSE_RECURRING_SCHEDULE_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The schedule is not valid.";
    };
    readonly EXPENSE_RECURRING_OWNER_NO_ACCESS: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "The person who owns this recurring expense can no longer create expenses in this company.";
    };
    readonly ACCOUNTING_LEDGER_DEFAULT_CONFLICT: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "A ledger named \"{{name}}\" already exists in another group, so the \"{{key}}\" default cannot be set up.";
    };
    readonly BANKING_DOCUMENT_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Banking document not found.";
    };
    readonly BANKING_STATE_INVALID: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This banking document is {{status}}, so it cannot be {{action}}.";
    };
    readonly BANKING_VERSION_CONFLICT: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This banking document changed since you opened it. Refresh and try again.";
    };
    readonly BANKING_IDEMPOTENCY_MISMATCH: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This idempotency key was already used with different content.";
    };
    readonly BANKING_CASH_BANK_LEDGER_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The cash or bank account is missing, inactive or not a cash or bank ledger.";
    };
    readonly BANKING_COUNTERPARTY_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The party or ledger on this document cannot be used ({{reason}}).";
    };
    readonly BANKING_PARTY_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The party is missing or inactive.";
    };
    readonly BANKING_ALLOCATION_TARGET_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The document on allocation line {{lineNo}} cannot be settled ({{reason}}).";
    };
    readonly BANKING_ALLOCATION_EXCEEDS_BALANCE: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "Line {{lineNo}} allocates more than the balance of {{targetNumber}}, which is {{balance}}.";
    };
    readonly BANKING_ALLOCATION_EXCEEDS_AMOUNT: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The allocations total {{allocated}}, which is more than the amount {{amount}}.";
    };
    readonly BANKING_TARGET_HAS_ALLOCATIONS: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "{{number}} has {{count}} receipts or payments against it. Void or reallocate them first.";
    };
    readonly BANKING_VOUCHER_NOT_SETTLEABLE: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "This entry cannot be matched to invoices or bills ({{reason}}).";
    };
    readonly BANKING_SETTLEMENT_EXCEEDS_UNSETTLED: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The matches total {{requested}}, which is more than the unmatched amount of {{unsettled}}.";
    };
    readonly BANKING_SETTLEMENT_CHANGED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "The matches on this entry changed since you opened it. Refresh and try again.";
    };
    readonly BANKING_VOUCHER_SETTLED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This entry is matched to {{count}} invoices or bills. Remove the matches first.";
    };
    readonly BANKING_CHEQUE_POST_DATED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "The cheque is dated {{chequeDate}}, which is after the document date, so it cannot be posted yet.";
    };
    readonly BANKING_CHEQUE_NUMBER_USED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "Cheque number {{number}} is already used on this bank account.";
    };
    readonly BANKING_CHEQUE_STATE_INVALID: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This cheque is {{status}}, so it cannot be {{action}}.";
    };
    readonly BANKING_CHEQUE_CHARGES_NOT_ALLOWED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This cheque is {{status}}, so bank charges cannot be added.";
    };
    readonly BANKING_CHEQUE_CLEARED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This cheque has already cleared the bank.";
    };
    readonly BANKING_CONTRA_LEDGERS_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The two accounts of a contra entry are not valid ({{reason}}).";
    };
    readonly BANKING_INSTRUMENT_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The payment mode does not fit the account ({{reason}}).";
    };
    readonly BANKING_SALES_RECEIPT_RULES: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "A receipt from the sales screen must be a customer receipt fully allocated to invoices ({{reason}}).";
    };
    readonly BANKING_RECON_ACCOUNT_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The bank account is missing, inactive or has no ledger.";
    };
    readonly BANKING_RECON_ENTRY_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "A selected entry cannot be reconciled ({{reason}}).";
    };
    readonly BANKING_RECON_ALREADY_MATCHED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "A selected entry is already reconciled.";
    };
    readonly BANKING_RECON_UNBALANCED: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The selected book entries total {{bookTotal}} but the statement lines total {{statementTotal}}.";
    };
    readonly BANKING_RECON_SELECTION_CHANGED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "The entries changed since the proposal was made. Refresh and try again.";
    };
    readonly BANKING_RECON_NOT_CONFIRMED: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "Reconciling needs explicit confirmation.";
    };
    readonly BANKING_RECON_MATCH_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Reconciliation match not found.";
    };
    readonly BANKING_DECISION_PENDING: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This is waiting for a product decision ({{decision}}) and is not available yet.";
    };
    readonly REPORTS_UNKNOWN: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "There is no report called \"{{key}}\".";
    };
    readonly REPORTS_NOT_AVAILABLE: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "The report \"{{key}}\" is not available yet.";
    };
    readonly REPORTS_EXPORT_NOT_CONFIRMED: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "Exporting a report needs explicit confirmation.";
    };
    readonly REPORTS_EXPORT_TOO_LARGE: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "This report has {{rows}} rows, more than the export limit of {{limit}}. Narrow the dates or filters.";
    };
    readonly REPORTS_PDF_UNAVAILABLE: {
        readonly code: "INTERNAL";
        readonly status: 503;
        readonly en: "PDF export is not available right now. Try Excel instead, or try again later.";
    };
    readonly REPORTS_PARAMS_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "Some report filters are not valid.";
    };
    readonly REPORTS_RANGE_TOO_LONG: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The date range is too long. Choose at most {{maxDays}} days.";
    };
    readonly PAYMENT_REMINDER_NO_RECIPIENT: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "This customer has no email address. Enter at least one recipient.";
    };
    readonly PAYMENT_REMINDER_NOTHING_DUE: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This customer has nothing outstanding, so there is nothing to remind about.";
    };
    readonly PAYMENT_REMINDER_TOO_SOON: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "A reminder was already sent to this customer today (last at {{lastSentAt}}). Send another only if you are sure.";
    };
    readonly PAYMENT_REMINDER_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Reminder not found.";
    };
    readonly PAYMENT_PARTY_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "This party cannot be used here ({{reason}}).";
    };
    readonly PAYMENT_FOLLOW_UP_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Follow-up not found.";
    };
    readonly PAYMENT_FOLLOW_UP_ASSIGNEE_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The person you chose cannot be assigned follow-ups in this company.";
    };
    readonly PAYMENT_FOLLOW_UP_STATE_INVALID: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This follow-up is already {{status}} and can no longer be changed.";
    };
    readonly PAYMENT_FOLLOW_UP_VERSION_CONFLICT: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "Someone else changed this follow-up. Refresh and try again.";
    };
    readonly CLIENT_REQUEST_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Request not found.";
    };
    readonly CLIENT_REQUEST_SIDE_INVALID: {
        readonly code: "FORBIDDEN";
        readonly status: 403;
        readonly en: "Your access does not allow this action on client requests.";
    };
    readonly CLIENT_REQUEST_KIND_NOT_ALLOWED: {
        readonly code: "FORBIDDEN";
        readonly status: 403;
        readonly en: "A {{side}} user cannot do this on a {{kind}} request.";
    };
    readonly CLIENT_REQUEST_NO_FIRM: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This company has no accounting firm to ask. Questions go to the firm that manages your books.";
    };
    readonly CLIENT_REQUEST_LINK_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The item you linked cannot be used here ({{reason}}).";
    };
    readonly CLIENT_REQUEST_STATE_INVALID: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This request is {{status}}, so this action is not possible.";
    };
    readonly CLIENT_REQUEST_VERSION_CONFLICT: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "Someone else changed this request. Refresh and try again.";
    };
    readonly CLIENT_REQUEST_NOT_RAISER: {
        readonly code: "FORBIDDEN";
        readonly status: 403;
        readonly en: "Only the side that raised this request, and the person who created it or a manager, can do this.";
    };
    readonly CLIENT_REQUEST_DUE_DATE_PAST: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The due date cannot be in the past.";
    };
    readonly CLIENT_REQUEST_FILE_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "File not found.";
    };
    readonly CLIENT_REQUEST_FILE_TYPE_UNSUPPORTED: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 415;
        readonly en: "{{fileName}} is not a supported file. Attach a PDF, image (JPG, PNG, WebP), Excel (XLSX, XLS) or CSV file.";
    };
    readonly CLIENT_REQUEST_FILE_TOO_LARGE: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 413;
        readonly en: "A file is larger than the {{maxBytes}}-byte limit (10 MB per file).";
    };
    readonly CLIENT_REQUEST_FILE_EMPTY: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "A file you attached is empty.";
    };
    readonly CLIENT_REQUEST_FILE_LIMIT: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "A request can hold at most {{max}} files. Remove one or start a new request.";
    };
    readonly CLIENT_REQUEST_FILE_DUPLICATE: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "{{fileName}} is already on this request (uploaded {{uploadedAt}}).";
    };
    readonly CLIENT_REQUEST_FILE_NOT_OWNER: {
        readonly code: "FORBIDDEN";
        readonly status: 403;
        readonly en: "Only the person who uploaded a file can remove it.";
    };
    readonly CLIENT_REQUEST_FILE_LOCKED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "A file can be removed only within 24 hours of uploading it.";
    };
    readonly CLIENT_REQUEST_MULTIPART_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "The upload must have the text fields first, then 1 to 5 files in the \"file\" field.";
    };
    readonly STATEMENT_TXN_RECONCILED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This transaction is reconciled with the books. Undo the match first.";
    };
    readonly GST_COMPANY_NOT_REGISTERED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "Add the GSTIN and state of this company before preparing GST returns.";
    };
    readonly GST_PERIOD_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "This return period is not valid. Choose a month or quarter from July 2017 up to the current month.";
    };
    readonly GST_RATE_NOT_ZERO: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "Only 0% tax rates can be classified as nil rated, exempt or non-GST.";
    };
    readonly GST_TAX_RATE_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Tax rate not found.";
    };
    readonly GST_UQC_UNKNOWN: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "{{uqc}} is not a GST unit quantity code.";
    };
    readonly GST_SETTINGS_VERSION_CONFLICT: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "The GST settings were changed by someone else. Refresh and try again.";
    };
    readonly GST_RULE_KEY_UNKNOWN: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "This GST rule does not exist.";
    };
    readonly GST_RULE_VALUE_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The value is not valid for this rule ({{kind}}).";
    };
    readonly GST_SECTION_UNKNOWN: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "This GSTR-1 section does not exist.";
    };
    readonly GST_RULE_DUPLICATE: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This rule already has a value from that date. Choose a later date, or add a new row for a different date.";
    };
    readonly GST_2B_FILE_TYPE: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 415;
        readonly en: "Upload the GSTR-2B file as a .json or .xlsx file downloaded from the GST portal.";
    };
    readonly GST_2B_FILE_TOO_LARGE: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 413;
        readonly en: "This GSTR-2B file is too large ({{maxBytes}} bytes allowed).";
    };
    readonly GST_2B_DUPLICATE_FILE: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This GSTR-2B file is already uploaded and active.";
    };
    readonly GST_2B_UPLOAD_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "GSTR-2B upload not found.";
    };
    readonly GST_2B_UPLOAD_STATE_INVALID: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "The upload is {{status}}, so this action is not possible.";
    };
    readonly GST_2B_GSTIN_MISMATCH: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The GSTIN in this file is not the GSTIN of this company. Upload the 2B of this company.";
    };
    readonly GST_2B_PERIOD_MISSING: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The return period could not be found in this file.";
    };
    readonly GST_2B_PERIOD_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The return period in this file is not valid (it is before July 2017 or after the current month).";
    };
    readonly GST_2B_JSON_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "This file is not a GSTR-2B JSON downloaded from the GST portal.";
    };
    readonly GST_2B_PARSER_FAILED: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The Excel file could not be read. Try again, or upload the JSON file from the portal.";
    };
    readonly GST_EXPORT_NOT_CONFIRMED: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "Exporting a GST return file needs explicit confirmation.";
    };
    readonly GST_EXPORT_FORMAT_UNKNOWN: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "This export format is not available. Choose the offline-tool JSON, the offline-tool Excel or the working paper.";
    };
    readonly GST_2B_NOT_UPLOADED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "Upload the GSTR-2B for this month before matching it with your books.";
    };
    readonly GST_ITC_ROW_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "This GSTR-2B entry was not found in the active upload for this month.";
    };
    readonly GST_ITC_DOCUMENT_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "This bill or expense was not found.";
    };
    readonly GST_ITC_DOCUMENT_TAKEN: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This bill or expense is already linked to another GSTR-2B entry.";
    };
    readonly GST_ITC_DECISION_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "This decision is not possible for this GSTR-2B entry.";
    };
    readonly GST_RETURN_STATE_INVALID: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This return is {{status}}, so this action is not possible.";
    };
    readonly GST_DUE_RULE_MISSING: {
        readonly code: "INTERNAL";
        readonly status: 500;
        readonly en: "The GST due-date rule for {{key}} is not configured for this date.";
    };
    readonly GST_RETURN_VERSION_CONFLICT: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This return period was changed by someone else. Refresh and try again.";
    };
    readonly GST_RETURN_FILED_ON_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The filing date must fall between the first day of the return period and today.";
    };
    readonly GST_RETURN_ARN_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The ARN must be 15 letters and digits.";
    };
    readonly GST_RETURN_REASON_REQUIRED: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "Give a reason of at least 10 characters to reopen a filed return.";
    };
    readonly GST_SNAPSHOT_TOO_LARGE: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "This return is too large to keep a snapshot of. Contact support.";
    };
    readonly GST_RETURN_TYPE_UNKNOWN: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "This return type does not exist.";
    };
    readonly GST_SETOFF_EXISTS: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "A {{status}} voucher for this return already exists. Open it, or discard it to create a new one.";
    };
    readonly GST_SETOFF_NOTHING: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "There is no GST liability or credit in this period, so there is nothing to book.";
    };
    readonly GST_SETOFF_BANK_LEDGER_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "Choose a cash or bank account to pay the GST from.";
    };
    readonly GST_SETOFF_ACCOUNTING_PERMISSION: {
        readonly code: "FORBIDDEN";
        readonly status: 403;
        readonly en: "You need permission to create accounting vouchers to book GST entries.";
    };
    readonly BRAND_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Brand not found.";
    };
    readonly BRAND_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The brand is not valid: {{detail}}";
    };
    readonly BRAND_COLOR_INVALID: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "\"{{token}}\" must be a #RRGGBB colour ({{mode}} mode); the overlay must be rgba().";
    };
    readonly BRAND_FONT_NOT_ALLOWED: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "This font is not on the allowed list.";
    };
    readonly BRAND_RADIUS_NOT_ALLOWED: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "This corner radius is not on the allowed list.";
    };
    readonly BRAND_CONTRAST_FAILED: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "{{count}} colour pairs do not have enough contrast. See the details.";
    };
    readonly BRAND_FIELD_FORBIDDEN: {
        readonly code: "FORBIDDEN";
        readonly status: 403;
        readonly en: "You cannot change \"{{field}}\" on a brand.";
    };
    readonly BRAND_VERSION_CONFLICT: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This brand was changed by someone else. Reload and try again.";
    };
    readonly BRAND_PARTNER_TAKEN: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This partner already has a brand. Unassign it first.";
    };
    readonly BRAND_DEFAULT_IMMUTABLE: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "The platform default brand cannot be assigned or archived.";
    };
    readonly BRAND_ASSIGNED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "Unassign this brand from its partner before archiving it.";
    };
    readonly BRAND_ARCHIVED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This brand is archived. Restore it first.";
    };
    readonly BRAND_NOT_ARCHIVED: {
        readonly code: "CONFLICT";
        readonly status: 409;
        readonly en: "This brand is not archived.";
    };
    readonly BRAND_ASSET_TOO_LARGE: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 413;
        readonly en: "The image is larger than {{maxBytes}} bytes.";
    };
    readonly BRAND_ASSET_TYPE: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "Upload a PNG, JPEG or WebP logo, or a PNG or ICO favicon. SVG is not accepted.";
    };
    readonly BRAND_ASSET_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "This brand has no uploaded file of that kind.";
    };
    readonly AUDIT_ENTRY_NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly en: "Audit entry not found.";
    };
    readonly AUDIT_EXPORT_NOT_CONFIRMED: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 400;
        readonly en: "Confirm the export before downloading the audit log.";
    };
    readonly AUDIT_EXPORT_TOO_LARGE: {
        readonly code: "VALIDATION_FAILED";
        readonly status: 422;
        readonly en: "This export has {{rows}} rows; the limit is {{limit}}. Narrow the filters and try again.";
    };
};
export type { ErrorReasonParams };
/**
 * Renders an English template. `{{name}}` is replaced by the param. A missing
 * param leaves the placeholder unchanged and calls `onMissing` (a warning,
 * never a throw: this runs while building an error response).
 */
export declare function renderEn(template: string, params: Record<string, string | number> | undefined, onMissing?: (name: string) => void): string;
