import { pgEnum } from 'drizzle-orm/pg-core';
/**
 * Shared enumerations. Kept in one file because several of them appear in more
 * than one domain — `scopeType` in particular is the backbone of RBAC.
 */
/** Where a role or an assignment applies (HANDOFF §5.1). */
export const scopeType = pgEnum('scope_type', ['platform', 'partner', 'ca_firm', 'company']);
/** Permission actions. Fixed vocabulary — a contract shared with the frontend (HANDOFF §5.2). */
export const permissionAction = pgEnum('permission_action', [
    'view',
    'create',
    'edit',
    'delete',
    'approve',
    'export',
    'print',
    'share',
]);
export const userStatus = pgEnum('user_status', ['invited', 'active', 'suspended', 'disabled']);
export const tenantStatus = pgEnum('tenant_status', ['active', 'suspended', 'closed']);
/** T-0601 D8: `ended` = ended by the firm/partner/platform; `revoked` = revoked by the client. */
/** Membership state per scope (T-0702). A membership never grants access; role assignments do. */
export const memberStatus = pgEnum('member_status', ['active', 'deactivated']);
export const engagementStatus = pgEnum('engagement_status', ['active', 'ended', 'revoked']);
/** Why a session ended. Reaches the client, because the wording differs per reason. */
export const sessionRevokeReason = pgEnum('session_revoke_reason', [
    'superseded',
    'logout',
    'password_change',
    'mfa_reset',
    'admin',
    'expired',
]);
// ------------------------------------------------------- masters (T-0301)
/**
 * Deactivation status for a masters row. Deliberately NOT `tenantStatus`
 * (`active | suspended | closed`) — those words describe a tenant's
 * commercial lifecycle and mean nothing for a ledger or a party (T-0301).
 */
export const masterStatus = pgEnum('master_status', ['active', 'inactive']);
/** The four-way split a balance sheet and a P&L are defined by (HANDOFF §6.1, T-0301). */
export const ledgerNature = pgEnum('ledger_nature', ['asset', 'liability', 'income', 'expense']);
/** Debit or credit side of an opening balance (HANDOFF §6.1's `opening_dr_cr`). */
export const drCr = pgEnum('dr_cr', ['dr', 'cr']);
/** PRD §4.2 lists Customers/Suppliers as separate screens over one `parties` concept with a type flag. */
export const partyType = pgEnum('party_type', ['customer', 'supplier', 'both']);
/** A service item has no stock, no reorder level, and a SAC rather than an HSN (T-0301). */
export const itemType = pgEnum('item_type', ['goods', 'service']);
/** Goods carry HSN, services carry SAC — the HSN summary report needs the distinction (T-0301). */
export const hsnKind = pgEnum('hsn_kind', ['hsn', 'sac']);
// ------------------------------------------------- statement engine (T-0402)
/** Lifecycle of an uploaded statement file. `needs_mapping` = spreadsheet columns must be mapped by the user (M2-D18). */
export const statementUploadStatus = pgEnum('statement_upload_status', [
    'queued',
    'processing',
    'needs_mapping',
    'parsed',
    'failed',
    'discarded',
]);
/** Mirrors the parser contract's `fileType`; the API accepts pdf/xlsx/xls/csv, never image. */
export const statementFileType = pgEnum('statement_file_type', ['pdf', 'image', 'xlsx', 'xls', 'csv']);
/** xlsx and xls share one remembered mapping ('spreadsheet'); csv has its own. */
export const statementMappingSourceKind = pgEnum('statement_mapping_source_kind', ['spreadsheet', 'csv']);
export const statementMappingOrigin = pgEnum('statement_mapping_origin', ['auto', 'remembered', 'user']);
export const statementBalanceCheck = pgEnum('statement_balance_check', ['ok', 'mismatch', 'unavailable']);
/** Debit (money out) = purchase side; credit (money in) = sales side (PO-3). */
export const statementSide = pgEnum('statement_side', ['purchase', 'sales']);
/** Used for `side_source`. */
export const statementValueSource = pgEnum('statement_value_source', ['auto', 'user']);
export const statementLinkSource = pgEnum('statement_link_source', ['auto', 'user', 'created']);
export const statementTxnChannel = pgEnum('statement_txn_channel', [
    'upi',
    'neft',
    'imps',
    'rtgs',
    'nach',
    'cheque',
    'cash',
    'bank',
    'transfer',
    'other',
]);
export const statementPartyStatus = pgEnum('statement_party_status', ['active', 'merged']);
export const statementPartyOrigin = pgEnum('statement_party_origin', ['detected', 'manual']);
export const statementAliasOrigin = pgEnum('statement_alias_origin', ['detected', 'manual', 'rename', 'merge']);
// ------------------------------------------------------- accounting (T-0801)
export const voucherType = pgEnum('voucher_type', [
    'journal',
    'payment',
    'receipt',
    'contra',
    'sales',
    'purchase',
    'debit_note',
    'credit_note',
]);
/** `draft -> posted -> voided`, and `draft -> discarded`. Only `posted` is in the books (T-0801 D1). */
export const voucherStatus = pgEnum('voucher_status', ['draft', 'posted', 'voided', 'discarded']);
/** `closed` is reserved for M11 (year-end); M3 never closes a year. */
export const fyStatus = pgEnum('fy_status', ['open', 'closed']);
/** T-0704 / Q-ACC-07 A: the legal entity type year-end closing will need. */
export const companyEntityType = pgEnum('company_entity_type', [
    'proprietorship',
    'partnership',
    'llp',
    'private_limited',
    'public_limited',
]);
//# sourceMappingURL=enums.js.map