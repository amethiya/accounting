/**
 * Shared enumerations. Kept in one file because several of them appear in more
 * than one domain — `scopeType` in particular is the backbone of RBAC.
 */
/** Where a role or an assignment applies (HANDOFF §5.1). */
export declare const scopeType: import("drizzle-orm/pg-core").PgEnum<["platform", "partner", "ca_firm", "company"]>;
/** Permission actions. Fixed vocabulary — a contract shared with the frontend (HANDOFF §5.2). */
export declare const permissionAction: import("drizzle-orm/pg-core").PgEnum<["view", "create", "edit", "delete", "approve", "export", "print", "share"]>;
export declare const userStatus: import("drizzle-orm/pg-core").PgEnum<["invited", "active", "suspended", "disabled"]>;
export declare const tenantStatus: import("drizzle-orm/pg-core").PgEnum<["active", "suspended", "closed"]>;
/** T-0601 D8: `ended` = ended by the firm/partner/platform; `revoked` = revoked by the client. */
/** Membership state per scope (T-0702). A membership never grants access; role assignments do. */
export declare const memberStatus: import("drizzle-orm/pg-core").PgEnum<["active", "deactivated"]>;
export declare const engagementStatus: import("drizzle-orm/pg-core").PgEnum<["active", "ended", "revoked"]>;
/** Why a session ended. Reaches the client, because the wording differs per reason. */
export declare const sessionRevokeReason: import("drizzle-orm/pg-core").PgEnum<["superseded", "logout", "password_change", "mfa_reset", "admin", "expired"]>;
/**
 * Deactivation status for a masters row. Deliberately NOT `tenantStatus`
 * (`active | suspended | closed`) — those words describe a tenant's
 * commercial lifecycle and mean nothing for a ledger or a party (T-0301).
 */
export declare const masterStatus: import("drizzle-orm/pg-core").PgEnum<["active", "inactive"]>;
/** The four-way split a balance sheet and a P&L are defined by (HANDOFF §6.1, T-0301). */
export declare const ledgerNature: import("drizzle-orm/pg-core").PgEnum<["asset", "liability", "income", "expense"]>;
/** Debit or credit side of an opening balance (HANDOFF §6.1's `opening_dr_cr`). */
export declare const drCr: import("drizzle-orm/pg-core").PgEnum<["dr", "cr"]>;
/** PRD §4.2 lists Customers/Suppliers as separate screens over one `parties` concept with a type flag. */
export declare const partyType: import("drizzle-orm/pg-core").PgEnum<["customer", "supplier", "both"]>;
/** A service item has no stock, no reorder level, and a SAC rather than an HSN (T-0301). */
export declare const itemType: import("drizzle-orm/pg-core").PgEnum<["goods", "service"]>;
/** Goods carry HSN, services carry SAC — the HSN summary report needs the distinction (T-0301). */
export declare const hsnKind: import("drizzle-orm/pg-core").PgEnum<["hsn", "sac"]>;
/** Lifecycle of an uploaded statement file. `needs_mapping` = spreadsheet columns must be mapped by the user (M2-D18). */
export declare const statementUploadStatus: import("drizzle-orm/pg-core").PgEnum<["queued", "processing", "needs_mapping", "parsed", "failed", "discarded"]>;
/** Mirrors the parser contract's `fileType`; the API accepts pdf/xlsx/xls/csv, never image. */
export declare const statementFileType: import("drizzle-orm/pg-core").PgEnum<["pdf", "image", "xlsx", "xls", "csv"]>;
/** xlsx and xls share one remembered mapping ('spreadsheet'); csv has its own. */
export declare const statementMappingSourceKind: import("drizzle-orm/pg-core").PgEnum<["spreadsheet", "csv"]>;
export declare const statementMappingOrigin: import("drizzle-orm/pg-core").PgEnum<["auto", "remembered", "user"]>;
export declare const statementBalanceCheck: import("drizzle-orm/pg-core").PgEnum<["ok", "mismatch", "unavailable"]>;
/** Debit (money out) = purchase side; credit (money in) = sales side (PO-3). */
export declare const statementSide: import("drizzle-orm/pg-core").PgEnum<["purchase", "sales"]>;
/** Used for `side_source`. */
export declare const statementValueSource: import("drizzle-orm/pg-core").PgEnum<["auto", "user"]>;
export declare const statementLinkSource: import("drizzle-orm/pg-core").PgEnum<["auto", "user", "created"]>;
export declare const statementTxnChannel: import("drizzle-orm/pg-core").PgEnum<["upi", "neft", "imps", "rtgs", "nach", "cheque", "cash", "bank", "transfer", "other"]>;
export declare const statementPartyStatus: import("drizzle-orm/pg-core").PgEnum<["active", "merged"]>;
export declare const statementPartyOrigin: import("drizzle-orm/pg-core").PgEnum<["detected", "manual"]>;
export declare const statementAliasOrigin: import("drizzle-orm/pg-core").PgEnum<["detected", "manual", "rename", "merge"]>;
export declare const voucherType: import("drizzle-orm/pg-core").PgEnum<["journal", "payment", "receipt", "contra", "sales", "purchase", "debit_note", "credit_note"]>;
/** `draft -> posted -> voided`, and `draft -> discarded`. Only `posted` is in the books (T-0801 D1). */
export declare const voucherStatus: import("drizzle-orm/pg-core").PgEnum<["draft", "posted", "voided", "discarded"]>;
/** `closed` is reserved for M11 (year-end); M3 never closes a year. */
export declare const fyStatus: import("drizzle-orm/pg-core").PgEnum<["open", "closed"]>;
/** T-0704 / Q-ACC-07 A: the legal entity type year-end closing will need. */
export declare const companyEntityType: import("drizzle-orm/pg-core").PgEnum<["proprietorship", "partnership", "llp", "private_limited", "public_limited"]>;
