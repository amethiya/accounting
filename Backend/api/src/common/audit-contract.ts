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
  record(event: AuditEvent, actor?: { userId?: string; ip?: string; requestId?: string }): Promise<void>;
  /** Writes inside the caller's request transaction: the entry commits or rolls back with the change it describes. */
  recordOn(client: PoolClient, event: AuditEvent, actor?: { userId?: string; ip?: string; requestId?: string }): Promise<void>;
  /**
   * `recordOn` for an event about a scope other than the request's active one
   * (a company-B role grant made while acting in company A). The audit insert
   * policy would reject the foreign `company_id`, so the scope is widened for
   * that one INSERT and restored. Only for callers that have ALREADY proven the
   * actor's authority over the event's scope; it checks nothing itself.
   */
  recordOnAcrossScopes(
    client: PoolClient,
    event: AuditEvent,
    actor?: { userId?: string; ip?: string; requestId?: string },
  ): Promise<void>;
}

/** Action names used by more than one module, so they cannot drift apart. */
export const AUDIT_ACTIONS = {
  LOGIN: 'auth.login',
  // T-4702 — audit log export. Entity type `audit_log`; summary holds format, row count and filters.
  AUDIT_EXPORTED: 'audit.exported',
  LOGIN_FAILED: 'auth.login_failed',
  LOGOUT: 'auth.logout',
  SESSION_REVOKED: 'auth.session.revoked',
  SIGN_IN_STOPPED: 'auth.sign_in_stopped',
  SIGN_IN_ALLOWED: 'auth.sign_in_allowed',
  ACCOUNT_UNLOCKED: 'auth.account_unlocked',
  SIGNED_OUT_BY_PLATFORM: 'auth.signed_out_everywhere',
  PASSWORD_CHANGED: 'auth.password_changed',
  MFA_ENABLED: 'auth.mfa_enabled',
  MFA_DISABLED: 'auth.mfa_disabled',
  ROLE_ASSIGNED: 'rbac.role_assigned',
  ROLE_REVOKED: 'rbac.role_revoked',
  ROLE_PERMISSIONS_CHANGED: 'rbac.role.permissions_changed',
  // M48 — custom roles. Entity type `role` (`partner` for the last).
  CUSTOM_ROLE_CREATED: 'rbac.custom_role_created',
  CUSTOM_ROLE_UPDATED: 'rbac.custom_role_updated',
  CUSTOM_ROLE_DELETED: 'rbac.custom_role_deleted',
  PARTNER_CLIENT_ROLES_CHANGED: 'rbac.partner_client_roles_changed',
  COMPANY_CREATED: 'tenancy.company_created',
  COMPANY_SWITCHED: 'tenancy.company_switched',
  COMPANY_UPDATED: 'tenancy.company_updated',
  // T-0704 — entity type `company`.
  COMPANY_PROFILE_UPDATED: 'tenancy.company_profile_updated',
  COMPANY_LOGO_UPDATED: 'tenancy.company_logo_updated',
  PARTNER_CREATED: 'tenancy.partner_created',
  PARTNER_UPDATED: 'tenancy.partner_updated',
  PARTNER_ONBOARDED: 'tenancy.partner_onboarded',
  CA_FIRM_CREATED: 'tenancy.ca_firm_created',
  CA_FIRM_UPDATED: 'tenancy.ca_firm_updated',
  MEMBERSHIP_ADDED: 'tenancy.membership_added',
  MEMBERSHIP_REMOVED: 'tenancy.membership_removed',
  // T-0601 — practice access. Entity type `ca_firm_client` (the engagement).
  ENGAGEMENT_CREATED: 'tenancy.engagement_created',
  ENGAGEMENT_LINKED: 'tenancy.engagement_linked',
  ENGAGEMENT_ENDED: 'tenancy.engagement_ended',
  ENGAGEMENT_REVOKED: 'tenancy.engagement_revoked',
  ENGAGEMENT_RESTORED: 'tenancy.engagement_restored',
  ENGAGEMENT_STAFF_CHANGED: 'tenancy.engagement_staff_changed',
  // T-0702 — members and profile. Role changes keep ROLE_ASSIGNED / ROLE_REVOKED (rbac).
  MEMBER_DEACTIVATED: 'users.member_deactivated',
  MEMBER_REACTIVATED: 'users.member_reactivated',
  PROFILE_UPDATED: 'auth.profile_updated',
  // T-0703 — invitations. Entity type `user_invitation`. Summaries hold the e-mail DOMAIN and role slugs, never a token or its hash.
  USER_INVITED: 'users.invited',
  USER_INVITATION_RESENT: 'users.invitation_resent',
  USER_INVITATION_REVOKED: 'users.invitation_revoked',
  USER_INVITATION_ACCEPTED: 'users.invitation_accepted',
  // M46 — support access with consent. Entity type `support_access`, always on the company. VIEWED: one row per request read.
  SUPPORT_ACCESS_REQUESTED: 'support.access_requested',
  SUPPORT_ACCESS_APPROVED: 'support.access_approved',
  SUPPORT_ACCESS_DECLINED: 'support.access_declined',
  SUPPORT_ACCESS_WITHDRAWN: 'support.access_withdrawn',
  SUPPORT_ACCESS_ENDED: 'support.access_ended',
  SUPPORT_ACCESS_VIEWED: 'support.books_viewed',
  // T-0902 — number series settings. Entity types `company_series_template` / `number_series`.
  NUMBERING_TEMPLATE_CHANGED: 'numbering.template_changed',
  NUMBERING_YEAR_SERIES_CHANGED: 'numbering.year_series_changed',
  // T-0301 — four constants, not twenty-four: the resource is carried by the
  // existing `entityType` field (`MasterEntityType`, masters.types.ts), not
  // baked into the action name. See masters.service.ts's audit helper.
  MASTER_CREATED: 'masters.created',
  MASTER_UPDATED: 'masters.updated',
  MASTER_STATUS_CHANGED: 'masters.status_changed',
  MASTER_DEFAULTS_PROVISIONED: 'masters.defaults_provisioned',
  // T-0402 — Statement Engine. Every row is `entityType: 'statement_upload'`.
  STATEMENT_UPLOADED: 'statement.uploaded',
  STATEMENT_UPLOAD_RETRIED: 'statement.upload_retried',
  STATEMENT_MAPPING_REQUIRED: 'statement.mapping_required',
  STATEMENT_COLUMN_MAPPING_SUBMITTED: 'statement.column_mapping_submitted',
  STATEMENT_UPLOAD_DISCARDED: 'statement.upload_discarded',
  STATEMENT_PARSE_COMPLETED: 'statement.parse_completed',
  STATEMENT_PARSE_FAILED: 'statement.parse_failed',
  // T-0403 — review and assignment. Entity types: statement_party / statement_txn.
  STATEMENT_TXNS_ASSIGNED: 'statement.txns_assigned',
  STATEMENT_TXNS_UNASSIGNED: 'statement.txns_unassigned',
  STATEMENT_TXN_SIDE_CHANGED: 'statement.txn_side_changed',
  STATEMENT_TXN_DUPLICATE_CLEARED: 'statement.txn_duplicate_cleared',
  STATEMENT_PARTY_CREATED: 'statement.party_created',
  STATEMENT_PARTY_UPDATED: 'statement.party_updated',
  STATEMENT_PARTY_MERGED: 'statement.party_merged',
  STATEMENT_PARTY_MASTERS_LINKED: 'statement.party_masters_linked',
  STATEMENT_PARTY_LEDGER_SETTLED: 'statement.party_ledger_settled',
  STATEMENT_PARTY_LEDGER_UNSETTLED: 'statement.party_ledger_unsettled',
  // T-0404 — party-ledger export. Entity: statement_party (one party) or statement_export (all).
  STATEMENT_EXPORTED: 'statement.exported',
  // T-0803 — posting. TXNS_POSTED: entity statement_post_batch. TXNS_UNPOSTED: entity statement_txn (the first row; the summary lists them).
  STATEMENT_TXNS_POSTED: 'statement.txns_posted',
  STATEMENT_TXNS_UNPOSTED: 'statement.txns_unposted',
  // T-5501 - bank rules. Entity `statement_rule`.
  STATEMENT_RULE_CREATED: 'statement.rule_created',
  STATEMENT_RULE_UPDATED: 'statement.rule_updated',
  STATEMENT_RULE_PAUSED: 'statement.rule_paused',
  STATEMENT_RULE_RESUMED: 'statement.rule_resumed',
  STATEMENT_RULE_REMOVED: 'statement.rule_removed',
  STATEMENT_RULE_APPLIED: 'statement.rule_applied',
  // T-5502 - tax customers held back. Entity `tds_held_back`.
  TDS_HELD_RECORDED: 'tds.held.recorded',
  TDS_HELD_PROOF_SET: 'tds.held.proof_set',
  TDS_HELD_CANCELLED: 'tds.held.cancelled',
  TDS_HELD_EXPORTED: 'tds.held.exported',
  // T-5503 - small balances cleared together. Entity `small_balance_write_off`.
  SMALL_BALANCES_WRITTEN_OFF: 'banking.small_balance.written_off',
  SMALL_BALANCE_CANCELLED: 'banking.small_balance.cancelled',
  // T-1202 — inventory valuation. Entity `financial_year`.
  INVENTORY_VALUATION_METHOD_SET: 'inventory.valuation_method.set',
  // T-1203 - godowns. Entity `godown`. Summary: name, code, previous/new status; never the address.
  INVENTORY_GODOWN_CREATED: 'inventory.godown.created',
  INVENTORY_GODOWN_UPDATED: 'inventory.godown.updated',
  INVENTORY_GODOWN_STATUS_CHANGED: 'inventory.godown.status_changed',
  INVENTORY_GODOWN_DEFAULT_CHANGED: 'inventory.godown.default_changed',
  // T-0801 — accounting. Entity `voucher`, except the two settings actions (entity `accounting_settings`).
  ACCOUNTING_VOUCHER_DRAFTED: 'accounting.voucher_drafted',
  ACCOUNTING_VOUCHER_DRAFT_UPDATED: 'accounting.voucher_draft_updated',
  ACCOUNTING_VOUCHER_DRAFT_DISCARDED: 'accounting.voucher_draft_discarded',
  ACCOUNTING_VOUCHER_POSTED: 'accounting.voucher_posted',
  ACCOUNTING_VOUCHER_EDITED: 'accounting.voucher_edited',
  ACCOUNTING_VOUCHER_VOIDED: 'accounting.voucher_voided',
  ACCOUNTING_VOUCHER_REVERSED: 'accounting.voucher_reversed',
  ACCOUNTING_BOOKS_START_CHANGED: 'accounting.books_start_changed',
  ACCOUNTING_PERIOD_LOCK_CHANGED: 'accounting.period_lock_changed',
  // T-6506. Entity `audit_lock`. Never a password, not even a hash.
  ACCOUNTING_AUDIT_PASSWORD_SET: 'accounting.audit_password_set',
  ACCOUNTING_AUDIT_PASSWORD_RESET: 'accounting.audit_password_reset',
  ACCOUNTING_AUDIT_LOCKED: 'accounting.audit_locked',
  ACCOUNTING_AUDIT_UNLOCKED: 'accounting.audit_unlocked',
  // Entity `memo_entry` (T-6504).
  ACCOUNTING_MEMO_SAVED: 'accounting.memo_saved',
  ACCOUNTING_MEMO_CONVERTED: 'accounting.memo_converted',
  ACCOUNTING_MEMO_CANCELLED: 'accounting.memo_cancelled',
  // T-2002 - year-end. Entity `financial_year`. The summary carries the lock change, so no separate lock event is written.
  ACCOUNTING_YEAR_CLOSED: 'accounting.year_closed',
  ACCOUNTING_YEAR_REOPENED: 'accounting.year_reopened',
  // T-1204 - inventory documents. Entity `stock_transfer` / `stock_adjustment`. Summaries carry number, date and line count, never line detail.
  INVENTORY_STOCK_TRANSFER_CREATED: 'inventory.stock_transfer.created',
  INVENTORY_STOCK_TRANSFER_UPDATED: 'inventory.stock_transfer.updated',
  INVENTORY_STOCK_TRANSFER_POSTED: 'inventory.stock_transfer.posted',
  INVENTORY_STOCK_TRANSFER_DISCARDED: 'inventory.stock_transfer.discarded',
  INVENTORY_STOCK_TRANSFER_VOIDED: 'inventory.stock_transfer.voided',
  INVENTORY_STOCK_ADJUSTMENT_CREATED: 'inventory.stock_adjustment.created',
  INVENTORY_STOCK_ADJUSTMENT_UPDATED: 'inventory.stock_adjustment.updated',
  INVENTORY_STOCK_ADJUSTMENT_POSTED: 'inventory.stock_adjustment.posted',
  INVENTORY_STOCK_ADJUSTMENT_DISCARDED: 'inventory.stock_adjustment.discarded',
  INVENTORY_STOCK_ADJUSTMENT_VOIDED: 'inventory.stock_adjustment.voided',
  // Batches and serial numbers. Entity `stock_lot`, or `item` when existing stock is given its batches.
  INVENTORY_LOT_UPDATED: 'inventory.lot.updated',
  INVENTORY_LOTS_ASSIGNED: 'inventory.lots.assigned',
  // T-6604 to T-6607. Entities `item`, `barcode_settings` (id = company id) and `stock_count`.
  INVENTORY_ITEM_VALUATION_METHOD_SET: 'inventory.item_valuation_method.set',
  INVENTORY_BARCODE_SETTINGS_CHANGED: 'inventory.barcode_settings.changed',
  INVENTORY_PACKING_SETUP_CHANGED: 'inventory.packing_setup.changed',
  INVENTORY_STOCK_COUNT_CREATED: 'inventory.stock_count.created',
  INVENTORY_STOCK_COUNT_FINISHED: 'inventory.stock_count.finished',
  INVENTORY_STOCK_COUNT_DISCARDED: 'inventory.stock_count.discarded',
  // T-0901 — company settings. Entity `company_settings`, id = company id. No free text (terms, footer) in summaries.
  SETTINGS_GENERAL_CHANGED: 'settings.general_changed',
  SETTINGS_ENTRY_RULES_CHANGED: 'settings.entry_rules_changed',
  SETTINGS_DOCUMENT_DEFAULTS_CHANGED: 'settings.document_defaults_changed',
  SETTINGS_PRINT_CHANGED: 'settings.print_changed',
  // T-6510. Says which part and whether it was set or removed, never what is in it.
  SETTINGS_SIGNATURE_CHANGED: 'settings.signature_changed',
  // T-6509
  BANKING_CHEQUE_LAYOUT_CHANGED: 'banking.cheque_layout_changed',
  BANKING_CHEQUE_PRINTED: 'banking.cheque_printed',
  SETTINGS_REVIEW_POLICY_CHANGED: 'settings.review_policy_changed',
  SETTINGS_FEATURES_CHANGED: 'settings.features_changed',
  // T-1001 — review pipeline. Entity `review_item`. Summary: type, description, amount, number, from/to state, route; never snapshots or comment text.
  REVIEW_SUBMITTED: 'review.submitted',
  REVIEW_WITHDRAWN: 'review.withdrawn',
  REVIEW_APPROVED: 'review.approved',
  REVIEW_LEVEL_APPROVED: 'review.level_approved',
  REVIEW_RETURNED: 'review.returned',
  REVIEW_DISCARDED: 'review.discarded',
  REVIEW_VOIDED: 'review.voided',
  REVIEW_REVIEWER_EDITED: 'review.reviewer_edited',
  // T-1003 — summary: itemId, visibility; never the comment text.
  REVIEW_COMMENTED: 'review.commented',
  // T-1004 — entity `review_bulk_run`. Summary: counts, totals, first and last voucher number; never document content.
  REVIEW_BULK_APPROVED: 'review.bulk_approved',
  // T-1101 — entity `review_firm_settings`, id = firm id. Summary: from/to slaHours, version.
  REVIEW_FIRM_SETTINGS_CHANGED: 'review.firm_settings_changed',
  // M20 - entity `approval_rule`. Summary: name, route, type, band, role slugs, active.
  BUDGET_CREATED: 'budget.created',
  BUDGET_UPDATED: 'budget.updated',
  BUDGET_DELETED: 'budget.deleted',
  GROUP_CREATED: 'company_group.created',
  GROUP_UPDATED: 'company_group.updated',
  GROUP_DELETED: 'company_group.deleted',
  GROUP_ADJUSTMENT_CREATED: 'company_group.adjustment_created',
  GROUP_ADJUSTMENT_DELETED: 'company_group.adjustment_deleted',
  APPROVAL_RULE_CREATED: 'approval_rule.created',
  APPROVAL_RULE_UPDATED: 'approval_rule.updated',
  APPROVAL_RULE_DELETED: 'approval_rule.deleted',
  // T-1301 - sales. Entity `sales_document`: summary carries type, number, date, customer id, totals and line count, never line detail, notes or addresses.
  SALES_DOCUMENT_CREATED: 'sales.document.created',
  SALES_DOCUMENT_UPDATED: 'sales.document.updated',
  SALES_DOCUMENT_ISSUED: 'sales.document.issued',
  SALES_DOCUMENT_POSTED: 'sales.document.posted',
  SALES_DOCUMENT_DISCARDED: 'sales.document.discarded',
  SALES_DOCUMENT_VOIDED: 'sales.document.voided',
  SALES_DOCUMENT_CLOSED: 'sales.document.closed',
  SALES_DOCUMENT_REOPENED: 'sales.document.reopened',
  SALES_DOCUMENT_OUTCOME_SET: 'sales.document.outcome_set',
  SALES_DOCUMENT_AGENT_SET: 'sales.document.agent_set',
  SALES_PACKING_LIST_SAVED: 'sales.packing_list.saved',
  // Entity `sales_agent`. Summary: name, commission percent, status; never the phone or email.
  SALES_AGENT_CREATED: 'sales.agent.created',
  SALES_AGENT_UPDATED: 'sales.agent.updated',
  // M23 — summaries hold the channel and counts only, never a link, a recipient or the message.
  SALES_DOCUMENT_SHARED: 'sales.document.shared',
  SALES_DOCUMENT_SHARE_REVOKED: 'sales.document.share_revoked',
  // T-1301 - recurring invoices. Entity `sales_recurring_profile`.
  SALES_RECURRING_CREATED: 'sales.recurring.created',
  SALES_RECURRING_UPDATED: 'sales.recurring.updated',
  SALES_RECURRING_PAUSED: 'sales.recurring.paused',
  SALES_RECURRING_RESUMED: 'sales.recurring.resumed',
  SALES_RECURRING_ENDED: 'sales.recurring.ended',
  SALES_RECURRING_GENERATED: 'sales.recurring.generated',
  // T-1401 - purchase. Entity `purchase_document`: summary carries type, number, date, supplier id, totals and line count, never line detail, notes or addresses.
  PURCHASE_DOCUMENT_CREATED: 'purchase.document.created',
  PURCHASE_DOCUMENT_UPDATED: 'purchase.document.updated',
  PURCHASE_DOCUMENT_ISSUED: 'purchase.document.issued',
  PURCHASE_DOCUMENT_POSTED: 'purchase.document.posted',
  PURCHASE_DOCUMENT_DISCARDED: 'purchase.document.discarded',
  PURCHASE_DOCUMENT_VOIDED: 'purchase.document.voided',
  PURCHASE_DOCUMENT_CLOSED: 'purchase.document.closed',
  PURCHASE_DOCUMENT_REOPENED: 'purchase.document.reopened',
  // T-1401 - purchase attachments. Entity `purchase_attachment`: summary carries document id, file name, size and content type, never file content.
  PURCHASE_ATTACHMENT_ADDED: 'purchase.attachment.added',
  PURCHASE_ATTACHMENT_REMOVED: 'purchase.attachment.removed',
  // T-1501 - expenses. Entity `expense`: summary carries number, date, payment mode, party id, totals and line count, never line detail, notes or vendor text.
  EXPENSE_CREATED: 'expense.created',
  EXPENSE_UPDATED: 'expense.updated',
  EXPENSE_POSTED: 'expense.posted',
  EXPENSE_DISCARDED: 'expense.discarded',
  EXPENSE_VOIDED: 'expense.voided',
  // T-1501 - expense receipts. Entity `expense_receipt`: summary carries expense id, file name, size and content type, never file content or extracted values.
  EXPENSE_RECEIPT_UPLOADED: 'expense.receipt.uploaded',
  EXPENSE_RECEIPT_LINKED: 'expense.receipt.linked',
  EXPENSE_RECEIPT_UNLINKED: 'expense.receipt.unlinked',
  EXPENSE_RECEIPT_REMOVED: 'expense.receipt.removed',
  // T-1501 - recurring expenses. Entity `expense_recurring_profile`: summary carries name, schedule and counts, never the template.
  EXPENSE_RECURRING_CREATED: 'expense.recurring.created',
  EXPENSE_RECURRING_UPDATED: 'expense.recurring.updated',
  EXPENSE_RECURRING_PAUSED: 'expense.recurring.paused',
  EXPENSE_RECURRING_RESUMED: 'expense.recurring.resumed',
  EXPENSE_RECURRING_ENDED: 'expense.recurring.ended',
  EXPENSE_RECURRING_GENERATED: 'expense.recurring.generated',
  // T-1601 - banking documents. Entity `banking_document`: summary carries doc type, number, date, amount, counterparty id and kind, instrument, allocation count; never narration, cheque bank text or allocation detail.
  BANKING_DOCUMENT_CREATED: 'banking.document.created',
  BANKING_DOCUMENT_UPDATED: 'banking.document.updated',
  BANKING_DOCUMENT_POSTED: 'banking.document.posted',
  BANKING_DOCUMENT_DISCARDED: 'banking.document.discarded',
  BANKING_DOCUMENT_VOIDED: 'banking.document.voided',
  BANKING_DOCUMENT_REALLOCATED: 'banking.document.reallocated',
  // T-1601 - cheques. Entity `banking_document` (the cheque lives on the document): summary carries cheque number, presented or bounced date, charges.
  BANKING_CHEQUE_PRESENTED: 'banking.cheque.presented',
  BANKING_CHEQUE_BOUNCED: 'banking.cheque.bounced',
  // T-1601 - bank reconciliation. Entity `bank_recon_match`: summary carries bank account id, method, cleared date, totals and entry counts.
  BANKING_RECON_MATCHED: 'banking.recon.matched',
  BANKING_RECON_AUTO_MATCHED: 'banking.recon.auto_matched',
  BANKING_RECON_UNDONE: 'banking.recon.undone',
  // T-4202 - settle-on-account. Entity `voucher`: summary carries voucherId, number, before/after settled totals and target count; never narration.
  BANKING_VOUCHER_SETTLEMENTS_CHANGED: 'banking.voucher.settlements_changed',
  // T-4205 - uploaded-file retention. Entity `file_retention`, scope company: summary carries counts per kind and up to 100 ids, never file names or content.
  FILE_RETENTION_PURGED: 'file_retention.purged',
  // T-6001 — someone asked for a backup in the admin portal.
  BACKUP_STARTED: 'platform.backup_started',
  // T-1301 - ledger defaults. Entity `accounting_ledger_default`, id = ledger id. Summary: key, ledger name, adopted or created.
  ACCOUNTING_LEDGER_DEFAULT_PROVISIONED: 'accounting.ledger_default.provisioned',
  // T-1701 - reports. Entity `report`, id = report key: summary carries format, row count and filter summary, never row content. The payment actions are used from T-1712 (entity `payment_reminder` / `payment_follow_up`).
  REPORT_EXPORTED: 'report.exported',
  REPORT_PRINTED: 'report.printed',
  // T-2005 - entity `itr_pack`, id = export id: summary carries the year, provisional, sections, sha256 and size, never figures.
  REPORT_ITR_PACK_EXPORTED: 'report.itr_pack_exported',
  PAYMENT_REMINDER_QUEUED: 'payment.reminder.queued',
  PAYMENT_REMINDER_SENT: 'payment.reminder.sent',
  PAYMENT_REMINDER_FAILED: 'payment.reminder.failed',
  // T-1712 (Q-RPT-02 A): entity `payment_reminder_template`, id = company id; summary carries the locale and whether it was reset, never the text.
  PAYMENT_REMINDER_TEMPLATE_UPDATED: 'payment.reminder.template_updated',
  PAYMENT_FOLLOW_UP_CREATED: 'payment.follow_up.created',
  PAYMENT_FOLLOW_UP_UPDATED: 'payment.follow_up.updated',
  PAYMENT_FOLLOW_UP_CLOSED: 'payment.follow_up.closed',
  // T-1801 - client requests. Entity `client_request`, id = request id; summary carries ref, kind and status, never a message body (an internal note audits as REPLIED with visibility internal).
  CLIENT_REQUEST_RAISED: 'client_request.raised',
  CLIENT_REQUEST_UPDATED: 'client_request.updated',
  CLIENT_REQUEST_REPLIED: 'client_request.replied',
  CLIENT_REQUEST_RESOLVED: 'client_request.resolved',
  CLIENT_REQUEST_CANCELLED: 'client_request.cancelled',
  CLIENT_REQUEST_REOPENED: 'client_request.reopened',
  // T-1802 - entity `client_request_file`, id = file id; summary carries the request ref, file name, size and content type, never content.
  CLIENT_REQUEST_FILE_ADDED: 'client_request.file_added',
  CLIENT_REQUEST_FILE_REMOVED: 'client_request.file_removed',
  // T-2601 - entity `document_file`, id = file id; summary carries folder, file name, size and content type (and what changed), never content.
  PORTAL_PAPERS_SENT: 'portal.papers_sent',
  PORTAL_PAPER_REMOVED: 'portal.paper_removed',
  PORTAL_PAPERS_MARKED: 'portal.papers_marked',
  PORTAL_PAPER_USED: 'portal.paper_used',
  PORTAL_PAPERS_MOVED: 'portal.papers_moved',
  // Entity `paper_list` (id = the firm or the company) and `paper_month`; the summary has the kinds, the due day, the month and what was said.
  PORTAL_LIST_CHANGED: 'portal.list_changed',
  PORTAL_MONTH_MARKED: 'portal.month_marked',
  PORTAL_MONTH_REMINDED: 'portal.month_reminded',
  PORTAL_LOGIN_CREATED: 'portal.login_created',
  PORTAL_LOGIN_RESET: 'portal.login_reset',
  PORTAL_LOGIN_TURNED_OFF: 'portal.login_turned_off',
  PORTAL_LOGIN_TURNED_ON: 'portal.login_turned_on',
  // Entity `sign_off`; the summary has what it is about and the hash of the figures, never the figures.
  SIGN_OFF_ASKED: 'sign_off.asked',
  SIGN_OFF_APPROVED: 'sign_off.approved',
  SIGN_OFF_CHANGES_ASKED: 'sign_off.changes_asked',
  SIGN_OFF_CANCELLED: 'sign_off.cancelled',
  SIGN_OFF_OUTDATED: 'sign_off.outdated',

  DOCUMENT_FILE_ADDED: 'documents.file_added',
  DOCUMENT_FILE_UPDATED: 'documents.file_updated',
  DOCUMENT_FILE_REMOVED: 'documents.file_removed',
  // T-2601 / T-2602 - scope ca_firm. Entity `firm_task` or `firm_task_rule`; summary carries the ref or title and the changed values, never notes.
  FIRM_TASK_CREATED: 'firm_task.created',
  FIRM_TASK_UPDATED: 'firm_task.updated',
  FIRM_TASK_DELETED: 'firm_task.deleted',
  // T-5804 - steps and comments. Entity `firm_task`; the summary carries the step's words, never a comment's.
  FIRM_TASK_STEP_ADDED: 'firm_task.step_added',
  FIRM_TASK_STEP_UPDATED: 'firm_task.step_updated',
  FIRM_TASK_STEP_DELETED: 'firm_task.step_deleted',
  FIRM_TASK_COMMENT_ADDED: 'firm_task.comment_added',
  FIRM_TASK_COMMENT_UPDATED: 'firm_task.comment_updated',
  FIRM_TASK_COMMENT_DELETED: 'firm_task.comment_deleted',
  FIRM_TASK_RULE_CREATED: 'firm_task.rule_created',
  FIRM_TASK_RULE_UPDATED: 'firm_task.rule_updated',
  FIRM_TASK_RULE_DELETED: 'firm_task.rule_deleted',
  // T-5802 - an accounting firm's fees. Entity `firm_client_fee`, id = client company (settings: the firm). The first three are in
  // the firm's log and never carry an amount; BILLED is in the log of the company that made the invoice.
  FIRM_FEE_SET: 'firm_fee.set',
  FIRM_FEE_REMOVED: 'firm_fee.removed',
  FIRM_FEE_SETTINGS_SAVED: 'firm_fee.settings_saved',
  FIRM_FEE_BILLED: 'firm_fee.billed',
  // T-5801 - balance sheet in the CA format. Entities `ledger` and `ca_format_note`; the text itself is not in the log.
  CA_FORMAT_LEDGER_MOVED: 'ca_format.ledger_moved',
  CA_FORMAT_NOTE_SAVED: 'ca_format.note_saved',
  // T-1901 - GST foundation. GST_SETTINGS_UPDATED: entity `gst_settings`, id = company id, summary carries the changed fields and new version. GST_RATE_CLASSIFICATION_SET: entity `gst_rate_classification`, id = tax rate id, summary carries rate name and category (null = removed). GST_UNIT_MAPPING_SET: entity `gst_unit_mapping`, id = company id, summary carries unit and UQC (null = removed). GST_RULE_ADDED: scope platform, entity `gst_rule`, summary carries key, effective_from and value.
  GST_SETTINGS_UPDATED: 'gst.settings.updated',
  GST_RATE_CLASSIFICATION_SET: 'gst.rate_classification.set',
  GST_UNIT_MAPPING_SET: 'gst.unit_mapping.set',
  GST_RULE_ADDED: 'gst.rule.added',
  // T-1905 - entity `gst_2b_upload`, id = upload id. GST_2B_UPLOADED: file name, size, sha256. GST_2B_IMPORTED: period, row count, status, error code; never row contents. GST_2B_DISCARDED: period, whether it was active.
  GST_2B_UPLOADED: 'gst.2b.uploaded',
  GST_2B_IMPORTED: 'gst.2b.imported',
  GST_2B_DISCARDED: 'gst.2b.discarded',
  // T-2101 - entity `book_import`, id = import id. Summaries carry file names, sizes, counts, dates and error codes; never account names or amounts. BOOKS_EXPORTED: entity `company`; format, dates, counts.
  BOOK_IMPORT_UPLOADED: 'imports.books.uploaded',
  BOOK_IMPORT_MAPPED: 'imports.books.mapped',
  BOOK_IMPORT_CONFIRMED: 'imports.books.confirmed',
  BOOK_IMPORT_COMPLETED: 'imports.books.completed',
  BOOK_IMPORT_DISCARDED: 'imports.books.discarded',
  BOOK_IMPORT_UNDONE: 'imports.books.undone',
  BOOKS_EXPORTED: 'exports.books.exported',
  // K15 - entity `online_shop`; summaries carry the shop's name and its GSTIN, never buyers or amounts.
  ONLINE_SHOP_CREATED: 'online_sales.shop_created',
  ONLINE_SHOP_UPDATED: 'online_sales.shop_updated',
  // T-1903 - entity `gst_return`, id = company id; summary carries return type, period, format, document count and error check count, never row contents.
  GST_RETURN_EXPORTED: 'gst_return.exported',
  // T-1907 - same entity and summary shape as the export (returnType, period, format), written when the PDF print is produced.
  GST_RETURN_PRINTED: 'gst_return.printed',
  // T-1906 - entity `gst_itc_decision`, id = company id; summary carries the 2B row key, action, document id and type, reason. Never amounts of other tenants; never row contents.
  GST_DRAFT_BILLS_MADE: 'gst.draft_bills.made',
  GST_ITC_DECISION_SET: 'gst.itc_decision.set',
  GST_ITC_DECISION_CLEARED: 'gst.itc_decision.cleared',
  // T-1908 - entity `gst_return_period`, id = period row id; summary carries returnType and period; FILED adds filedOn and arn, REOPENED adds reason. Never snapshot contents.
  GST_RETURN_PREPARED: 'gst_return.prepared',
  GST_RETURN_UNPREPARED: 'gst_return.unprepared',
  GST_RETURN_FILED: 'gst_return.filed',
  GST_RETURN_REOPENED: 'gst_return.reopened',
  // T-1909 - entity `gst_return_period`, id = period row id; summary carries period, kind (setoff or payment), voucherId and cashTotal. Never ledger balances.
  /** T-5803 - summary carries the year and the changed values. */
  GST_ANNUAL_RETURN_SAVED: 'gst_return.annual_saved',
  GST_SETOFF_DRAFTED: 'gst.setoff_drafted',
  // T-4901 (M13) - entity `tds_entry` / `tds_deposit` / `tds_party` / `tds_document` / `tds_settings`. Summary carries kind, section code, amounts and voucher id; never a PAN.
  TDS_SETTINGS_UPDATED: 'tds.settings.updated',
  TDS_PARTY_SECTION_SET: 'tds.party_section.set',
  TDS_DOCUMENT_EXCLUDED: 'tds.document.excluded',
  TDS_DOCUMENT_INCLUDED: 'tds.document.included',
  TDS_ENTRY_RECORDED: 'tds.entry.recorded',
  TDS_ENTRY_CANCELLED: 'tds.entry.cancelled',
  TDS_DEPOSIT_RECORDED: 'tds.deposit.recorded',
  TDS_DEPOSIT_CHALLAN_SET: 'tds.deposit.challan_set',
  TDS_DEPOSIT_CANCELLED: 'tds.deposit.cancelled',
  TDS_WORKING_EXPORTED: 'tds.working.exported',
  // T-2301 - brands (white-label). Entity `brand`. Scope = the acting scope (platform or partner). Summaries carry changed field and token NAMES, never full values or file content.
  BRAND_CREATED: 'branding.brand.created',
  BRAND_UPDATED: 'branding.brand.updated',
  BRAND_ASSIGNED: 'branding.brand.assigned',
  BRAND_ARCHIVED: 'branding.brand.archived',
  BRAND_RESTORED: 'branding.brand.restored',
  BRAND_ASSET_UPLOADED: 'branding.brand.asset_uploaded',
  BRAND_ASSET_REMOVED: 'branding.brand.asset_removed',
  // T-5601 - a partner's own web address. Entity `partner_domain`, id = the partner.
  BRAND_DOMAIN_SET: 'branding.domain.set',
  BRAND_DOMAIN_CONNECTED: 'branding.domain.connected',
  BRAND_DOMAIN_REMOVED: 'branding.domain.removed',
  // T-5002 — website demo requests. Entity type `website_lead`. Summaries never hold the visitor's details.
  WEBSITE_LEAD_STATUS_CHANGED: 'website.lead.status_changed',
  WEBSITE_LEAD_DELETED: 'website.lead.deleted',
  // Fixed assets - entities `asset_category`, `fixed_asset`, `depreciation_run`; summaries carry code, name, date and amount.
  ASSET_CATEGORY_SAVED: 'fixedassets.category_saved',
  ASSET_SAVED: 'fixedassets.asset_saved',
  ASSET_DISPOSED: 'fixedassets.asset_disposed',
  ASSET_DISPOSAL_UNDONE: 'fixedassets.disposal_undone',
  DEPRECIATION_POSTED: 'fixedassets.depreciation_posted',
  DEPRECIATION_UNDONE: 'fixedassets.depreciation_undone',
  ASSET_TAX_OPENING_SET: 'fixedassets.tax_opening_set',
  // T-2201 - plans and billing. Entities `plan`, `subscription`, `billing_invoice`, `billing_settings`. Scope = who acted; a payment
  // confirmed by the gateway is recorded in platform scope. Summaries carry ids, plan names, prices and states of the subscription only.
  PLAN_CREATED: 'plans.plan.created',
  PLAN_UPDATED: 'plans.plan.updated',
  PLAN_STATUS_CHANGED: 'plans.plan.status_changed',
  SUBSCRIPTION_CREATED: 'plans.subscription.created',
  SUBSCRIPTION_CHANGED: 'plans.subscription.changed',
  SUBSCRIPTION_ENDED: 'plans.subscription.ended',
  BILLING_INVOICE_ISSUED: 'plans.bill.issued',
  BILLING_INVOICE_PAID: 'plans.bill.paid',
  BILLING_INVOICE_VOIDED: 'plans.bill.voided',
  BILLING_PAYMENT_UNAPPLIED: 'plans.bill.payment_unapplied',
  BILLING_SETTINGS_UPDATED: 'plans.settings.updated',
  // Refer and earn - entities `referral` (id = referral id) and `referral_settings`. Summaries carry the code and amounts, never the other customer's name.
  REFERRAL_JOINED: 'plans.referral.joined',
  REFERRAL_EARNED: 'plans.referral.earned',
  REFERRAL_DECLINED: 'plans.referral.declined',
  REFERRAL_SETTINGS_UPDATED: 'plans.referral.settings_updated',
  // M43 - scope company (the partner's own company), entity `billing_invoice`, id = bill id; summary carries bill number, client, sales invoice id and amount before tax.
  BILLING_FEE_INVOICED: 'plans.bill.fee_invoiced',
  // Loans - entity `loan`; summaries carry code, name, date and amounts.
  LOAN_SAVED: 'loans.saved',
  LOAN_REPAID: 'loans.repaid',
  LOAN_REPAYMENT_UNDONE: 'loans.repayment_undone',
  LOAN_RATE_CHANGED: 'loans.rate_changed',
  // Small suppliers - entity `party` or the bill; summaries carry the size, days and dates.
  SMALL_SUPPLIER_SAVED: 'small_suppliers.supplier_saved',
  SMALL_SUPPLIER_BILL_DATE_SAVED: 'small_suppliers.bill_date_saved',
  // Tax notices - entity `tax_notice`; summaries carry code, subject and dates, never the reply or file content.
  NOTICE_SAVED: 'notices.saved',
  NOTICE_REPLIED: 'notices.replied',
  NOTICE_CLOSED: 'notices.closed',
  NOTICE_REOPENED: 'notices.reopened',
  NOTICE_FILE_ADDED: 'notices.file_added',
  NOTICE_FILE_REMOVED: 'notices.file_removed',
  // Interest on late payments - entity `late_interest_term`.
  LATE_INTEREST_TERM_SAVED: 'late_interest.term_saved',
  LATE_INTEREST_TERM_REMOVED: 'late_interest.term_removed',
  // GST on advances - entity `gst_advance`.
  GST_ADVANCE_RECORDED: 'gst.advance_recorded',
  GST_ADVANCE_ADJUSTED: 'gst.advance_adjusted',
  GST_ADVANCE_ADJUSTMENT_UNDONE: 'gst.advance_adjustment_undone',
  GST_ADVANCE_CANCELLED: 'gst.advance_cancelled',
  // E-way bills - entities `ewaybill`, `ewaybill_place`, `ewaybill_transporter`.
  EWAY_BILL_SAVED: 'ewaybill.saved',
  EWAY_BILL_NUMBER_SAVED: 'ewaybill.number_saved',
  EWAY_BILL_CANCELLED: 'ewaybill.cancelled',
  EWAY_BILL_FILE_MADE: 'ewaybill.file_made',
  EWAY_SETTINGS_SAVED: 'ewaybill.settings_saved',
  EWAY_PLACE_SAVED: 'ewaybill.place_saved',
  EWAY_TRANSPORTER_SAVED: 'ewaybill.transporter_saved',
  EWAY_BILL_MADE: 'ewaybill.made',
  EWAY_VEHICLE_CHANGED: 'ewaybill.vehicle_changed',
  // E-invoices - entity `einvoice`.
  EINVOICE_SETTINGS_SAVED: 'einvoice.settings_saved',
  EINVOICE_DETAILS_SAVED: 'einvoice.details_saved',
  EINVOICE_FILE_MADE: 'einvoice.file_made',
  EINVOICE_NUMBER_SAVED: 'einvoice.number_saved',
  EINVOICE_MADE: 'einvoice.made',
  EINVOICE_CANCELLED: 'einvoice.cancelled',
  // The connection to the GST company - entity `gst_connection`; a summary never carries the key.
  GST_CONNECT_COMPANY_SWITCHED: 'gst_connect.company_switched',
  GST_CONNECT_SETTINGS_SAVED: 'gst_connect.settings_saved',
  GST_CONNECT_KEY_CHANGED: 'gst_connect.key_changed',
  GST_CONNECT_KEY_REMOVED: 'gst_connect.key_removed',
  GST_CONNECT_SWITCHED: 'gst_connect.switched',
  // Cash plan - entities `cash_plan_item`, `cash_plan_settings`.
  CASH_PLAN_ITEM_SAVED: 'cash_plan.item_saved',
  CASH_PLAN_ITEM_REMOVED: 'cash_plan.item_removed',
  CASH_PLAN_SETTINGS_SAVED: 'cash_plan.settings_saved',
  // Sales leads - entities `lead`, `lead_stage`; summaries carry code, name and stage names, never phone or email.
  LEAD_SAVED: 'crm.lead_saved',
  LEAD_STAGE_CHANGED: 'crm.stage_changed',
  LEAD_CONVERTED: 'crm.lead_converted',
  LEAD_STAGE_SAVED: 'crm.stage_saved',
  // Payroll - entities `employee`, `payroll_run`, `payroll_settings`; summaries never carry pay, bank or identity numbers.
  EMPLOYEE_SAVED: 'payroll.employee_saved',
  EMPLOYEE_PAY_CHANGED: 'payroll.pay_changed',
  PAYROLL_SETTINGS_SAVED: 'payroll.settings_saved',
  PAYROLL_RUN_SAVED: 'payroll.run_saved',
  PAYROLL_RUN_APPROVED: 'payroll.run_approved',
  PAYROLL_RUN_REOPENED: 'payroll.run_reopened',
  PAYROLL_PAID: 'payroll.paid',
  PAYROLL_PAYMENT_UNDONE: 'payroll.payment_undone',
  // Job costing - entities `project`, `project_person`; summaries carry code, name and hours, never cost rates.
  PROJECT_SAVED: 'projects.project_saved',
  PROJECT_PERSON_SAVED: 'projects.person_saved',
  PROJECT_TIME_SAVED: 'projects.time_saved',
  PROJECT_TIME_REMOVED: 'projects.time_removed',
  PROJECT_ENTRY_ADDED: 'projects.entry_added',
  PROJECT_ENTRY_REMOVED: 'projects.entry_removed',
  PROJECT_INVOICED: 'projects.invoiced',
  // Procurement - entities `purchase_requisition`, `goods_receipt`, `purchase_bill`, `procurement_settings`.
  REQUISITION_SAVED: 'procurement.requisition_saved',
  REQUISITION_SUBMITTED: 'procurement.requisition_submitted',
  REQUISITION_DECIDED: 'procurement.requisition_decided',
  REQUISITION_CANCELLED: 'procurement.requisition_cancelled',
  REQUISITION_ORDERED: 'procurement.requisition_ordered',
  GOODS_RECEIVED: 'procurement.goods_received',
  GOODS_RECEIPT_VOIDED: 'procurement.goods_receipt_voided',
  BILL_DIFFERENCE_ACCEPTED: 'procurement.bill_difference_accepted',
  PROCUREMENT_SETTINGS_SAVED: 'procurement.settings_saved',
  // Manufacturing - entities `recipe`, `work_order`; summaries carry quantities, never costs.
  RECIPE_SAVED: 'manufacturing.recipe_saved',
  WORK_ORDER_SAVED: 'manufacturing.work_order_saved',
  WORK_ORDER_CANCELLED: 'manufacturing.work_order_cancelled',
  PRODUCTION_MOVED: 'manufacturing.production_moved',
  PRODUCTION_UNDONE: 'manufacturing.production_undone',
  // Job work - entity `job_order`; summaries carry quantities, never costs.
  JOB_ORDER_SAVED: 'job_work.order_saved',
  JOB_ORDER_CANCELLED: 'job_work.order_cancelled',
  JOB_ORDER_CLOSED: 'job_work.order_closed',
  JOB_GOODS_MOVED: 'job_work.goods_moved',
  JOB_STEP_UNDONE: 'job_work.step_undone',
  // Trading accounts - entity `trading_account`; summaries carry names and counts, never profit.
  TRADING_ACCOUNT_SAVED: 'trading_accounts.saved',
  TRADING_ACCOUNT_ASSIGNED: 'trading_accounts.assigned',
  // Shares - entities `share_scrip`, `share_trade`; summaries carry code, name, date, quantity and value, never the gain.
  SHARE_SCRIP_SAVED: 'shares.scrip_saved',
  SHARE_PRICE_SET: 'shares.price_set',
  SHARE_TRADE_SAVED: 'shares.trade_saved',
  SHARE_TRADE_UNDONE: 'shares.trade_undone',
  // Market yard - entities `yard_charge`, `yard_lot`, `yard_sale`, `yard_bill`; summaries carry codes, weights and amounts.
  YARD_CHARGE_SAVED: 'market_yard.charge_saved',
  YARD_LOT_SAVED: 'market_yard.lot_saved',
  YARD_LOT_VOIDED: 'market_yard.lot_voided',
  YARD_SALE_SAVED: 'market_yard.sale_saved',
  YARD_SALE_VOIDED: 'market_yard.sale_voided',
  YARD_BILL_MADE: 'market_yard.bill_made',
  YARD_BILL_VOIDED: 'market_yard.bill_voided',
  // Shop billing - entities `pos_shift`, `pos_sale`, `pos_settings`; summaries carry totals and ways of paying, never references.
  POS_SETTINGS_SAVED: 'pos.settings_saved',
  POS_SHIFT_OPENED: 'pos.shift_opened',
  POS_SHIFT_CLOSED: 'pos.shift_closed',
  POS_SHIFT_SETTLED: 'pos.shift_settled',
  POS_CASH_MOVED: 'pos.cash_moved',
  POS_SALE_MADE: 'pos.sale_made',
  POS_SALE_RETURNED: 'pos.sale_returned',
  POS_SALE_UNDONE: 'pos.sale_undone',
  // Foreign currency - entities `fx_document`, `fx_settlement`, `fx_revaluation`, `fx_rate`, `fx_lut`; summaries carry numbers, currency and totals.
  FX_RATE_SAVED: 'multicurrency.rate_saved',
  FX_RATE_REMOVED: 'multicurrency.rate_removed',
  FX_LUT_SAVED: 'multicurrency.lut_saved',
  FX_LUT_REMOVED: 'multicurrency.lut_removed',
  FX_DOCUMENT_MADE: 'multicurrency.document_made',
  FX_DOCUMENT_UNDONE: 'multicurrency.document_undone',
  FX_SHIPPING_SAVED: 'multicurrency.shipping_saved',
  FX_SETTLED: 'multicurrency.settled',
  FX_SETTLEMENT_UNDONE: 'multicurrency.settlement_undone',
  FX_REVALUED: 'multicurrency.revalued',
  FX_REVALUATION_UNDONE: 'multicurrency.revaluation_undone',
  // Help from AI (M57) - entities `ai_settings`, `ai_agreement`; summaries carry the company, limits and yes or no, never the key.
  AI_SETTINGS_SAVED: 'ai.settings_saved',
  AI_KEY_CHANGED: 'ai.key_changed',
  AI_KEY_REMOVED: 'ai.key_removed',
  AI_SWITCHED: 'ai.switched',
  AI_AGREEMENT_CHANGED: 'ai.agreement_changed',
} as const;
