import type { PoolClient } from 'pg';
import type { ScopeType } from './context.js';
/**
 * What every audit entry looks like at the call site (HANDOFF §9.3).
 *
 * The audit module owns the writing; every other module owns describing what
 * happened. Nothing secret belongs in `summary` — no tokens, no password
 * hashes, no MFA secrets, no recovery codes.
 */
export interface AuditEvent {
    /** Dotted verb: `auth.login`, `auth.session.revoked`, `rbac.role.permissions_changed`. */
    action: string;
    scopeType: ScopeType;
    scopeId?: string | null;
    companyId?: string | null;
    entityType?: string;
    entityId?: string;
    /** A description of the change. Values only when they are safe to keep forever. */
    summary?: Record<string, unknown>;
}
/**
 * Implemented by the audit module. Injected rather than imported directly where
 * practical, so a module never reaches into another module's repository
 * (HANDOFF §3.1, §9.12).
 */
export interface AuditWriter {
    record(event: AuditEvent, actor?: {
        userId?: string;
        ip?: string;
        requestId?: string;
    }): Promise<void>;
    /** Writes inside the caller's request transaction: the entry commits or rolls back with the change it describes. */
    recordOn(client: PoolClient, event: AuditEvent, actor?: {
        userId?: string;
        ip?: string;
        requestId?: string;
    }): Promise<void>;
    /**
     * `recordOn` for an event about a scope other than the request's active one
     * (a company-B role grant made while acting in company A). The audit insert
     * policy would reject the foreign `company_id`, so the scope is widened for
     * that one INSERT and restored. Only for callers that have ALREADY proven the
     * actor's authority over the event's scope; it checks nothing itself.
     */
    recordOnAcrossScopes(client: PoolClient, event: AuditEvent, actor?: {
        userId?: string;
        ip?: string;
        requestId?: string;
    }): Promise<void>;
}
/** Action names used by more than one module, so they cannot drift apart. */
export declare const AUDIT_ACTIONS: {
    readonly LOGIN: "auth.login";
    readonly AUDIT_EXPORTED: "audit.exported";
    readonly LOGIN_FAILED: "auth.login_failed";
    readonly LOGOUT: "auth.logout";
    readonly SESSION_REVOKED: "auth.session.revoked";
    readonly PASSWORD_CHANGED: "auth.password_changed";
    readonly MFA_ENABLED: "auth.mfa_enabled";
    readonly MFA_DISABLED: "auth.mfa_disabled";
    readonly ROLE_ASSIGNED: "rbac.role_assigned";
    readonly ROLE_REVOKED: "rbac.role_revoked";
    readonly ROLE_PERMISSIONS_CHANGED: "rbac.role.permissions_changed";
    readonly COMPANY_CREATED: "tenancy.company_created";
    readonly COMPANY_SWITCHED: "tenancy.company_switched";
    readonly COMPANY_UPDATED: "tenancy.company_updated";
    readonly COMPANY_PROFILE_UPDATED: "tenancy.company_profile_updated";
    readonly COMPANY_LOGO_UPDATED: "tenancy.company_logo_updated";
    readonly PARTNER_CREATED: "tenancy.partner_created";
    readonly PARTNER_UPDATED: "tenancy.partner_updated";
    readonly CA_FIRM_CREATED: "tenancy.ca_firm_created";
    readonly CA_FIRM_UPDATED: "tenancy.ca_firm_updated";
    readonly MEMBERSHIP_ADDED: "tenancy.membership_added";
    readonly MEMBERSHIP_REMOVED: "tenancy.membership_removed";
    readonly ENGAGEMENT_CREATED: "tenancy.engagement_created";
    readonly ENGAGEMENT_LINKED: "tenancy.engagement_linked";
    readonly ENGAGEMENT_ENDED: "tenancy.engagement_ended";
    readonly ENGAGEMENT_REVOKED: "tenancy.engagement_revoked";
    readonly ENGAGEMENT_RESTORED: "tenancy.engagement_restored";
    readonly ENGAGEMENT_STAFF_CHANGED: "tenancy.engagement_staff_changed";
    readonly MEMBER_DEACTIVATED: "users.member_deactivated";
    readonly MEMBER_REACTIVATED: "users.member_reactivated";
    readonly PROFILE_UPDATED: "auth.profile_updated";
    readonly USER_INVITED: "users.invited";
    readonly USER_INVITATION_RESENT: "users.invitation_resent";
    readonly USER_INVITATION_REVOKED: "users.invitation_revoked";
    readonly USER_INVITATION_ACCEPTED: "users.invitation_accepted";
    readonly NUMBERING_TEMPLATE_CHANGED: "numbering.template_changed";
    readonly NUMBERING_YEAR_SERIES_CHANGED: "numbering.year_series_changed";
    readonly MASTER_CREATED: "masters.created";
    readonly MASTER_UPDATED: "masters.updated";
    readonly MASTER_STATUS_CHANGED: "masters.status_changed";
    readonly MASTER_DEFAULTS_PROVISIONED: "masters.defaults_provisioned";
    readonly STATEMENT_UPLOADED: "statement.uploaded";
    readonly STATEMENT_UPLOAD_RETRIED: "statement.upload_retried";
    readonly STATEMENT_MAPPING_REQUIRED: "statement.mapping_required";
    readonly STATEMENT_COLUMN_MAPPING_SUBMITTED: "statement.column_mapping_submitted";
    readonly STATEMENT_UPLOAD_DISCARDED: "statement.upload_discarded";
    readonly STATEMENT_PARSE_COMPLETED: "statement.parse_completed";
    readonly STATEMENT_PARSE_FAILED: "statement.parse_failed";
    readonly STATEMENT_TXNS_ASSIGNED: "statement.txns_assigned";
    readonly STATEMENT_TXNS_UNASSIGNED: "statement.txns_unassigned";
    readonly STATEMENT_TXN_SIDE_CHANGED: "statement.txn_side_changed";
    readonly STATEMENT_TXN_DUPLICATE_CLEARED: "statement.txn_duplicate_cleared";
    readonly STATEMENT_PARTY_CREATED: "statement.party_created";
    readonly STATEMENT_PARTY_UPDATED: "statement.party_updated";
    readonly STATEMENT_PARTY_MERGED: "statement.party_merged";
    readonly STATEMENT_PARTY_MASTERS_LINKED: "statement.party_masters_linked";
    readonly STATEMENT_PARTY_LEDGER_SETTLED: "statement.party_ledger_settled";
    readonly STATEMENT_PARTY_LEDGER_UNSETTLED: "statement.party_ledger_unsettled";
    readonly STATEMENT_EXPORTED: "statement.exported";
    readonly STATEMENT_TXNS_POSTED: "statement.txns_posted";
    readonly STATEMENT_TXNS_UNPOSTED: "statement.txns_unposted";
    readonly INVENTORY_VALUATION_METHOD_SET: "inventory.valuation_method.set";
    readonly INVENTORY_GODOWN_CREATED: "inventory.godown.created";
    readonly INVENTORY_GODOWN_UPDATED: "inventory.godown.updated";
    readonly INVENTORY_GODOWN_STATUS_CHANGED: "inventory.godown.status_changed";
    readonly INVENTORY_GODOWN_DEFAULT_CHANGED: "inventory.godown.default_changed";
    readonly ACCOUNTING_VOUCHER_DRAFTED: "accounting.voucher_drafted";
    readonly ACCOUNTING_VOUCHER_DRAFT_UPDATED: "accounting.voucher_draft_updated";
    readonly ACCOUNTING_VOUCHER_DRAFT_DISCARDED: "accounting.voucher_draft_discarded";
    readonly ACCOUNTING_VOUCHER_POSTED: "accounting.voucher_posted";
    readonly ACCOUNTING_VOUCHER_EDITED: "accounting.voucher_edited";
    readonly ACCOUNTING_VOUCHER_VOIDED: "accounting.voucher_voided";
    readonly ACCOUNTING_VOUCHER_REVERSED: "accounting.voucher_reversed";
    readonly ACCOUNTING_BOOKS_START_CHANGED: "accounting.books_start_changed";
    readonly ACCOUNTING_PERIOD_LOCK_CHANGED: "accounting.period_lock_changed";
    readonly INVENTORY_STOCK_TRANSFER_CREATED: "inventory.stock_transfer.created";
    readonly INVENTORY_STOCK_TRANSFER_UPDATED: "inventory.stock_transfer.updated";
    readonly INVENTORY_STOCK_TRANSFER_POSTED: "inventory.stock_transfer.posted";
    readonly INVENTORY_STOCK_TRANSFER_DISCARDED: "inventory.stock_transfer.discarded";
    readonly INVENTORY_STOCK_TRANSFER_VOIDED: "inventory.stock_transfer.voided";
    readonly INVENTORY_STOCK_ADJUSTMENT_CREATED: "inventory.stock_adjustment.created";
    readonly INVENTORY_STOCK_ADJUSTMENT_UPDATED: "inventory.stock_adjustment.updated";
    readonly INVENTORY_STOCK_ADJUSTMENT_POSTED: "inventory.stock_adjustment.posted";
    readonly INVENTORY_STOCK_ADJUSTMENT_DISCARDED: "inventory.stock_adjustment.discarded";
    readonly INVENTORY_STOCK_ADJUSTMENT_VOIDED: "inventory.stock_adjustment.voided";
    readonly SETTINGS_GENERAL_CHANGED: "settings.general_changed";
    readonly SETTINGS_DOCUMENT_DEFAULTS_CHANGED: "settings.document_defaults_changed";
    readonly SETTINGS_PRINT_CHANGED: "settings.print_changed";
    readonly SETTINGS_REVIEW_POLICY_CHANGED: "settings.review_policy_changed";
    readonly SETTINGS_FEATURES_CHANGED: "settings.features_changed";
    readonly REVIEW_SUBMITTED: "review.submitted";
    readonly REVIEW_WITHDRAWN: "review.withdrawn";
    readonly REVIEW_APPROVED: "review.approved";
    readonly REVIEW_RETURNED: "review.returned";
    readonly REVIEW_DISCARDED: "review.discarded";
    readonly REVIEW_VOIDED: "review.voided";
    readonly REVIEW_REVIEWER_EDITED: "review.reviewer_edited";
    readonly REVIEW_COMMENTED: "review.commented";
    readonly REVIEW_BULK_APPROVED: "review.bulk_approved";
    readonly REVIEW_FIRM_SETTINGS_CHANGED: "review.firm_settings_changed";
    readonly SALES_DOCUMENT_CREATED: "sales.document.created";
    readonly SALES_DOCUMENT_UPDATED: "sales.document.updated";
    readonly SALES_DOCUMENT_ISSUED: "sales.document.issued";
    readonly SALES_DOCUMENT_POSTED: "sales.document.posted";
    readonly SALES_DOCUMENT_DISCARDED: "sales.document.discarded";
    readonly SALES_DOCUMENT_VOIDED: "sales.document.voided";
    readonly SALES_DOCUMENT_CLOSED: "sales.document.closed";
    readonly SALES_DOCUMENT_REOPENED: "sales.document.reopened";
    readonly SALES_DOCUMENT_OUTCOME_SET: "sales.document.outcome_set";
    readonly SALES_RECURRING_CREATED: "sales.recurring.created";
    readonly SALES_RECURRING_UPDATED: "sales.recurring.updated";
    readonly SALES_RECURRING_PAUSED: "sales.recurring.paused";
    readonly SALES_RECURRING_RESUMED: "sales.recurring.resumed";
    readonly SALES_RECURRING_ENDED: "sales.recurring.ended";
    readonly SALES_RECURRING_GENERATED: "sales.recurring.generated";
    readonly PURCHASE_DOCUMENT_CREATED: "purchase.document.created";
    readonly PURCHASE_DOCUMENT_UPDATED: "purchase.document.updated";
    readonly PURCHASE_DOCUMENT_ISSUED: "purchase.document.issued";
    readonly PURCHASE_DOCUMENT_POSTED: "purchase.document.posted";
    readonly PURCHASE_DOCUMENT_DISCARDED: "purchase.document.discarded";
    readonly PURCHASE_DOCUMENT_VOIDED: "purchase.document.voided";
    readonly PURCHASE_DOCUMENT_CLOSED: "purchase.document.closed";
    readonly PURCHASE_DOCUMENT_REOPENED: "purchase.document.reopened";
    readonly PURCHASE_ATTACHMENT_ADDED: "purchase.attachment.added";
    readonly PURCHASE_ATTACHMENT_REMOVED: "purchase.attachment.removed";
    readonly EXPENSE_CREATED: "expense.created";
    readonly EXPENSE_UPDATED: "expense.updated";
    readonly EXPENSE_POSTED: "expense.posted";
    readonly EXPENSE_DISCARDED: "expense.discarded";
    readonly EXPENSE_VOIDED: "expense.voided";
    readonly EXPENSE_RECEIPT_UPLOADED: "expense.receipt.uploaded";
    readonly EXPENSE_RECEIPT_LINKED: "expense.receipt.linked";
    readonly EXPENSE_RECEIPT_UNLINKED: "expense.receipt.unlinked";
    readonly EXPENSE_RECEIPT_REMOVED: "expense.receipt.removed";
    readonly EXPENSE_RECURRING_CREATED: "expense.recurring.created";
    readonly EXPENSE_RECURRING_UPDATED: "expense.recurring.updated";
    readonly EXPENSE_RECURRING_PAUSED: "expense.recurring.paused";
    readonly EXPENSE_RECURRING_RESUMED: "expense.recurring.resumed";
    readonly EXPENSE_RECURRING_ENDED: "expense.recurring.ended";
    readonly EXPENSE_RECURRING_GENERATED: "expense.recurring.generated";
    readonly BANKING_DOCUMENT_CREATED: "banking.document.created";
    readonly BANKING_DOCUMENT_UPDATED: "banking.document.updated";
    readonly BANKING_DOCUMENT_POSTED: "banking.document.posted";
    readonly BANKING_DOCUMENT_DISCARDED: "banking.document.discarded";
    readonly BANKING_DOCUMENT_VOIDED: "banking.document.voided";
    readonly BANKING_DOCUMENT_REALLOCATED: "banking.document.reallocated";
    readonly BANKING_CHEQUE_PRESENTED: "banking.cheque.presented";
    readonly BANKING_CHEQUE_BOUNCED: "banking.cheque.bounced";
    readonly BANKING_RECON_MATCHED: "banking.recon.matched";
    readonly BANKING_RECON_AUTO_MATCHED: "banking.recon.auto_matched";
    readonly BANKING_RECON_UNDONE: "banking.recon.undone";
    readonly BANKING_VOUCHER_SETTLEMENTS_CHANGED: "banking.voucher.settlements_changed";
    readonly FILE_RETENTION_PURGED: "file_retention.purged";
    readonly ACCOUNTING_LEDGER_DEFAULT_PROVISIONED: "accounting.ledger_default.provisioned";
    readonly REPORT_EXPORTED: "report.exported";
    readonly REPORT_PRINTED: "report.printed";
    readonly PAYMENT_REMINDER_QUEUED: "payment.reminder.queued";
    readonly PAYMENT_REMINDER_SENT: "payment.reminder.sent";
    readonly PAYMENT_REMINDER_FAILED: "payment.reminder.failed";
    readonly PAYMENT_REMINDER_TEMPLATE_UPDATED: "payment.reminder.template_updated";
    readonly PAYMENT_FOLLOW_UP_CREATED: "payment.follow_up.created";
    readonly PAYMENT_FOLLOW_UP_UPDATED: "payment.follow_up.updated";
    readonly PAYMENT_FOLLOW_UP_CLOSED: "payment.follow_up.closed";
    readonly CLIENT_REQUEST_RAISED: "client_request.raised";
    readonly CLIENT_REQUEST_UPDATED: "client_request.updated";
    readonly CLIENT_REQUEST_REPLIED: "client_request.replied";
    readonly CLIENT_REQUEST_RESOLVED: "client_request.resolved";
    readonly CLIENT_REQUEST_CANCELLED: "client_request.cancelled";
    readonly CLIENT_REQUEST_REOPENED: "client_request.reopened";
    readonly CLIENT_REQUEST_FILE_ADDED: "client_request.file_added";
    readonly CLIENT_REQUEST_FILE_REMOVED: "client_request.file_removed";
    readonly GST_SETTINGS_UPDATED: "gst.settings.updated";
    readonly GST_RATE_CLASSIFICATION_SET: "gst.rate_classification.set";
    readonly GST_UNIT_MAPPING_SET: "gst.unit_mapping.set";
    readonly GST_RULE_ADDED: "gst.rule.added";
    readonly GST_2B_UPLOADED: "gst.2b.uploaded";
    readonly GST_2B_IMPORTED: "gst.2b.imported";
    readonly GST_2B_DISCARDED: "gst.2b.discarded";
    readonly GST_RETURN_EXPORTED: "gst_return.exported";
    readonly GST_RETURN_PRINTED: "gst_return.printed";
    readonly GST_ITC_DECISION_SET: "gst.itc_decision.set";
    readonly GST_ITC_DECISION_CLEARED: "gst.itc_decision.cleared";
    readonly GST_RETURN_PREPARED: "gst_return.prepared";
    readonly GST_RETURN_UNPREPARED: "gst_return.unprepared";
    readonly GST_RETURN_FILED: "gst_return.filed";
    readonly GST_RETURN_REOPENED: "gst_return.reopened";
    readonly GST_SETOFF_DRAFTED: "gst.setoff_drafted";
    readonly BRAND_CREATED: "branding.brand.created";
    readonly BRAND_UPDATED: "branding.brand.updated";
    readonly BRAND_ASSIGNED: "branding.brand.assigned";
    readonly BRAND_ARCHIVED: "branding.brand.archived";
    readonly BRAND_RESTORED: "branding.brand.restored";
    readonly BRAND_ASSET_UPLOADED: "branding.brand.asset_uploaded";
    readonly BRAND_ASSET_REMOVED: "branding.brand.asset_removed";
};
