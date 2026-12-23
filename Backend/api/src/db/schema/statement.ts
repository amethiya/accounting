import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  boolean,
  char,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

import {
  statementAliasOrigin,
  statementBalanceCheck,
  statementFileType,
  statementLinkSource,
  statementMappingOrigin,
  statementMappingSourceKind,
  statementPartyOrigin,
  statementPartyStatus,
  statementSide,
  statementTxnChannel,
  statementUploadStatus,
  statementValueSource,
} from './enums.ts';
import { users } from './identity.ts';
import { bankAccounts, parties } from './masters.ts';
import { companies } from './tenancy.ts';

/**
 * T-0402 — the Statement Engine's five company-scoped tables (Module 2).
 *
 * Like masters.ts, this file exists for Drizzle's typing/inference only —
 * `0007_statement_engine.sql` is hand-written (RLS policies, partial unique
 * indexes and CHECK constraints are not something `drizzle-kit generate`
 * produces). Keep the column shapes in exact sync with that migration and
 * never feed this file to `drizzle-kit generate` for application.
 *
 * Money is NUMERIC(18,2) and stays a string end to end (HANDOFF §9.7).
 */

export const statementUploads = pgTable(
  'statement_uploads',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    bankAccountId: uuid('bank_account_id')
      .notNull()
      .references(() => bankAccounts.id, { onDelete: 'restrict' }),
    fileKey: text('file_key').notNull(),
    originalFilename: text('original_filename').notNull(),
    fileSizeBytes: integer('file_size_bytes').notNull(),
    fileSha256: char('file_sha256', { length: 64 }).notNull(),
    fileType: statementFileType('file_type').notNull(),
    status: statementUploadStatus('status').notNull().default('queued'),
    failureCode: text('failure_code'),
    failureMessage: text('failure_message'),
    attempts: integer('attempts').notNull().default(0),
    retryRound: integer('retry_round').notNull().default(0),
    parserUsed: text('parser_used'),
    bankDetected: text('bank_detected'),
    accountNumberDetected: text('account_number_detected'),
    pageCount: integer('page_count'),
    periodFrom: date('period_from'),
    periodTo: date('period_to'),
    openingBalance: numeric('opening_balance', { precision: 18, scale: 2 }),
    closingBalance: numeric('closing_balance', { precision: 18, scale: 2 }),
    warnings: jsonb('warnings').notNull().default(sql`'[]'::jsonb`),
    balanceCheck: statementBalanceCheck('balance_check'),
    rowCount: integer('row_count').notNull().default(0),
    balanceMismatchCount: integer('balance_mismatch_count').notNull().default(0),
    lowConfidenceCount: integer('low_confidence_count').notNull().default(0),
    duplicateCount: integer('duplicate_count').notNull().default(0),
    uploadedBy: uuid('uploaded_by')
      .notNull()
      .references(() => users.id),
    parsedAt: timestamp('parsed_at', { withTimezone: true }),
    discardedAt: timestamp('discarded_at', { withTimezone: true }),
    filePurgedAt: timestamp('file_purged_at', { withTimezone: true }),
    discardedBy: uuid('discarded_by').references(() => users.id),
    mappingRequest: jsonb('mapping_request'),
    columnMapping: jsonb('column_mapping'),
    columnMappingOrigin: statementMappingOrigin('column_mapping_origin'),
  },
  (table) => [
    uniqueIndex('statement_uploads_file_once')
      .on(table.companyId, table.bankAccountId, table.fileSha256)
      .where(sql`${table.status} <> 'discarded'`),
    index('statement_uploads_company_created_idx').on(table.companyId, sql`${table.createdAt} desc`),
    index('statement_uploads_company_bank_idx').on(table.companyId, table.bankAccountId),
    index('statement_uploads_company_status_idx').on(table.companyId, table.status),
  ],
);

export const statementParties = pgTable(
  'statement_parties',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    name: text('name').notNull(),
    nameKey: text('name_key').notNull(),
    partyId: uuid('party_id').references(() => parties.id, { onDelete: 'restrict' }),
    /** T-0804: the ledger this party settles to; mutually exclusive with `partyId` (CHECK in migration 0016). */
    ledgerId: uuid('ledger_id'),
    linkSource: statementLinkSource('link_source'),
    origin: statementPartyOrigin('origin').notNull(),
    status: statementPartyStatus('status').notNull().default('active'),
    mergedIntoId: uuid('merged_into_id').references((): AnyPgColumn => statementParties.id, { onDelete: 'restrict' }),
  },
  (table) => [
    uniqueIndex('statement_parties_company_name_key')
      .on(table.companyId, table.nameKey)
      .where(sql`${table.status} = 'active'`),
    uniqueIndex('statement_parties_company_party_key')
      .on(table.companyId, table.partyId)
      .where(sql`${table.partyId} is not null and ${table.status} = 'active'`),
    index('statement_parties_company_status_idx').on(table.companyId, table.status),
    index('statement_parties_company_ledger_idx')
      .on(table.companyId, table.ledgerId)
      .where(sql`${table.ledgerId} is not null`),
  ],
);

export const statementPartyAliases = pgTable(
  'statement_party_aliases',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    statementPartyId: uuid('statement_party_id')
      .notNull()
      .references(() => statementParties.id, { onDelete: 'restrict' }),
    aliasKey: text('alias_key').notNull(),
    sampleRaw: text('sample_raw').notNull(),
    origin: statementAliasOrigin('origin').notNull(),
  },
  (table) => [
    uniqueIndex('statement_party_aliases_company_key').on(table.companyId, table.aliasKey),
    index('statement_party_aliases_company_party_idx').on(table.companyId, table.statementPartyId),
  ],
);

export const statementTxns = pgTable(
  'statement_txns',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    uploadId: uuid('upload_id')
      .notNull()
      .references(() => statementUploads.id, { onDelete: 'restrict' }),
    bankAccountId: uuid('bank_account_id')
      .notNull()
      .references(() => bankAccounts.id, { onDelete: 'restrict' }),
    seq: integer('seq').notNull(),
    page: integer('page').notNull(),
    sourceRow: integer('source_row'),
    txnDate: date('txn_date').notNull(),
    narration: text('narration').notNull(),
    reference: text('reference'),
    debit: numeric('debit', { precision: 18, scale: 2 }),
    credit: numeric('credit', { precision: 18, scale: 2 }),
    runningBalance: numeric('running_balance', { precision: 18, scale: 2 }),
    confidence: numeric('confidence', { precision: 5, scale: 4 }).notNull(),
    balanceMismatch: boolean('balance_mismatch').notNull().default(false),
    channel: statementTxnChannel('channel').notNull(),
    detectedPartyRaw: text('detected_party_raw'),
    detectedPartyVpa: text('detected_party_vpa'),
    detectedPartyId: uuid('detected_party_id').references(() => statementParties.id, { onDelete: 'restrict' }),
    detectionScore: numeric('detection_score', { precision: 5, scale: 4 }),
    assignedPartyId: uuid('assigned_party_id').references(() => statementParties.id, { onDelete: 'restrict' }),
    assignedBy: uuid('assigned_by').references(() => users.id),
    assignedAt: timestamp('assigned_at', { withTimezone: true }),
    /** T-5501 (0088): the bank rule that filled the line in; (company_id, assigned_rule_id) is a composite FK. */
    assignedRuleId: uuid('assigned_rule_id'),
    side: statementSide('side').notNull(),
    sideSource: statementValueSource('side_source').notNull().default('auto'),
    duplicateOfTxnId: uuid('duplicate_of_txn_id').references((): AnyPgColumn => statementTxns.id, { onDelete: 'restrict' }),
    fingerprint: char('fingerprint', { length: 64 }),
    /** T-0803 (migration 0014): set when the row is posted; (company_id, voucher_id) is a composite FK to vouchers. */
    voucherId: uuid('voucher_id'),
    postedAt: timestamp('posted_at', { withTimezone: true }),
    postedBy: uuid('posted_by').references(() => users.id),
    postBatchId: uuid('post_batch_id'),
  },
  (table) => [
    uniqueIndex('statement_txns_voucher_key')
      .on(table.voucherId)
      .where(sql`${table.voucherId} is not null`),
    index('statement_txns_company_posted_idx').on(table.companyId, table.voucherId),
    uniqueIndex('statement_txns_upload_seq_key').on(table.uploadId, table.seq),
    index('statement_txns_company_assigned_idx').on(table.companyId, table.assignedPartyId),
    index('statement_txns_company_detected_idx')
      .on(table.companyId, table.detectedPartyId)
      .where(sql`${table.assignedPartyId} is null`),
    index('statement_txns_company_date_idx').on(table.companyId, table.txnDate),
    index('statement_txns_company_bank_fingerprint_idx')
      .on(table.companyId, table.bankAccountId, table.fingerprint)
      .where(sql`${table.fingerprint} is not null`),
    index('statement_txns_upload_idx').on(table.uploadId),
  ],
);

/** T-5501. Typing only: constraints, RLS and grants are hand-written in 0088_bank_rules.sql. */
export const statementBankRules = pgTable('statement_bank_rules', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id')
    .notNull()
    .references(() => companies.id),
  matchText: text('match_text').notNull(),
  matchKey: text('match_key').notNull(),
  direction: text('direction').notNull().default('any'),
  bankAccountId: uuid('bank_account_id'),
  amountMin: numeric('amount_min', { precision: 18, scale: 2 }),
  amountMax: numeric('amount_max', { precision: 18, scale: 2 }),
  statementPartyId: uuid('statement_party_id')
    .notNull()
    .references(() => statementParties.id),
  status: text('status').notNull().default('active'),
  createdBy: uuid('created_by')
    .notNull()
    .references(() => users.id),
  updatedBy: uuid('updated_by')
    .notNull()
    .references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const statementColumnMappings = pgTable(
  'statement_column_mappings',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    bankAccountId: uuid('bank_account_id')
      .notNull()
      .references(() => bankAccounts.id, { onDelete: 'restrict' }),
    sourceKind: statementMappingSourceKind('source_kind').notNull(),
    mapping: jsonb('mapping').notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    updatedBy: uuid('updated_by')
      .notNull()
      .references(() => users.id),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
  },
  (table) => [uniqueIndex('statement_column_mappings_key').on(table.companyId, table.bankAccountId, table.sourceKind)],
);

/** T-0803 — one row per successful post request: the idempotency record and its stored result. Never updated. */
export const statementPostBatches = pgTable(
  'statement_post_batches',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'restrict' }),
    idempotencyKey: text('idempotency_key').notNull(),
    requestHash: char('request_hash', { length: 64 }).notNull(),
    txnCount: integer('txn_count').notNull(),
    totalDebit: numeric('total_debit', { precision: 18, scale: 2 }).notNull(),
    totalCredit: numeric('total_credit', { precision: 18, scale: 2 }).notNull(),
    result: jsonb('result').notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('statement_post_batches_company_key').on(table.companyId, table.idempotencyKey)],
);
