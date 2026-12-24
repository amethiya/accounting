import { boolean, char, date, integer, jsonb, numeric, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { masterStatus } from './enums.ts';
import { users } from './identity.ts';
import { companies } from './tenancy.ts';

/**
 * T-1201 — inventory (M14). Typing/inference only; `0022_inventory.sql` is the
 * source of truth (composite FKs, CHECKs, the BKI01 guards, REVOKE DELETE, forced
 * RLS, partial unique indexes). Never feed this file to `drizzle-kit generate`
 * for application. Only the `inventory` module writes here, and only
 * `inventory.ledger.ts` writes `stock_movements` (HANDOFF §3.1).
 */
export const stockMovementKind = pgEnum('stock_movement_kind', ['transfer_out', 'transfer_in', 'adjustment_in', 'adjustment_out']);
export const stockDirection = pgEnum('stock_direction', ['in', 'out']);
export const inventoryDocStatus = pgEnum('inventory_doc_status', ['draft', 'posted', 'discarded', 'voided']);
export const stockAdjustmentReason = pgEnum('stock_adjustment_reason', ['shortage', 'damage', 'expiry', 'excess', 'physical_count', 'other']);
export const valuationMethod = pgEnum('valuation_method', ['weighted_average', 'fifo']);

export const godowns = pgTable('godowns', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id').notNull().references(() => companies.id),
  name: text('name').notNull(),
  code: text('code'),
  address: text('address'),
  isDefault: boolean('is_default').notNull().default(false),
  jobWork: boolean('job_work').notNull().default(false),
  status: masterStatus('status').notNull().default('active'),
  createdBy: uuid('created_by').references(() => users.id),
  updatedBy: uuid('updated_by').references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

const documentColumns = {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id').notNull().references(() => companies.id),
  status: inventoryDocStatus('status').notNull().default('draft'),
  version: integer('version').notNull().default(1),
  number: text('number'),
  seriesKey: text('series_key'),
  seriesSeq: numeric('series_seq', { precision: 20, scale: 0 }),
  financialYearId: uuid('financial_year_id'),
  date: date('date').notNull(),
  narration: text('narration'),
  createdBy: uuid('created_by').notNull().references(() => users.id),
  updatedBy: uuid('updated_by').references(() => users.id),
  postedBy: uuid('posted_by').references(() => users.id),
  approvedBy: uuid('approved_by').references(() => users.id),
  postedAt: timestamp('posted_at', { withTimezone: true }),
  voidedBy: uuid('voided_by').references(() => users.id),
  voidedAt: timestamp('voided_at', { withTimezone: true }),
  voidReason: text('void_reason'),
  idempotencyKey: text('idempotency_key'),
  idempotencyHash: char('idempotency_hash', { length: 64 }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
};

export const stockTransfers = pgTable('stock_transfers', {
  ...documentColumns,
  fromGodownId: uuid('from_godown_id').notNull(),
  toGodownId: uuid('to_godown_id').notNull(),
});

export const stockTransferLines = pgTable('stock_transfer_lines', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id').notNull(),
  transferId: uuid('transfer_id').notNull(),
  lineNo: integer('line_no').notNull(),
  itemId: uuid('item_id').notNull(),
  quantity: numeric('quantity', { precision: 18, scale: 4 }).notNull(),
  narration: text('narration'),
  lots: jsonb('lots').notNull().default([]),
});

export const stockAdjustments = pgTable('stock_adjustments', { ...documentColumns });

export const stockAdjustmentLines = pgTable('stock_adjustment_lines', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id').notNull(),
  adjustmentId: uuid('adjustment_id').notNull(),
  lineNo: integer('line_no').notNull(),
  itemId: uuid('item_id').notNull(),
  godownId: uuid('godown_id').notNull(),
  direction: stockDirection('direction').notNull(),
  quantity: numeric('quantity', { precision: 18, scale: 4 }).notNull(),
  unitCost: numeric('unit_cost', { precision: 18, scale: 4 }),
  reason: stockAdjustmentReason('reason').notNull(),
  narration: text('narration'),
  lots: jsonb('lots').notNull().default([]),
});

export const stockMovements = pgTable('stock_movements', {
  id: uuid('id').primaryKey().defaultRandom(),
  seq: numeric('seq', { precision: 20, scale: 0 }).notNull(),
  companyId: uuid('company_id').notNull(),
  itemId: uuid('item_id').notNull(),
  godownId: uuid('godown_id').notNull(),
  movementDate: date('movement_date').notNull(),
  kind: stockMovementKind('kind').notNull(),
  direction: stockDirection('direction').notNull(),
  quantity: numeric('quantity', { precision: 18, scale: 4 }).notNull(),
  unitCost: numeric('unit_cost', { precision: 18, scale: 4 }),
  sourceModule: text('source_module').notNull(),
  sourceType: text('source_type').notNull(),
  sourceId: uuid('source_id').notNull(),
  sourceLineId: uuid('source_line_id'),
  createdBy: uuid('created_by').notNull().references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  voidedAt: timestamp('voided_at', { withTimezone: true }),
  voidedBy: uuid('voided_by').references(() => users.id),
  voidReason: text('void_reason'),
});

export const inventoryValuationMethods = pgTable('inventory_valuation_methods', {
  companyId: uuid('company_id').notNull(),
  financialYearId: uuid('financial_year_id').notNull(),
  method: valuationMethod('method').notNull(),
  setBy: uuid('set_by').notNull().references(() => users.id),
  setAt: timestamp('set_at', { withTimezone: true }).notNull().defaultNow(),
});

/** `0098_batches_and_serials.sql`: a batch of an item, or one unit of it when the item is tracked by serial number. */
export const stockLots = pgTable('stock_lots', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id').notNull().references(() => companies.id),
  itemId: uuid('item_id').notNull(),
  code: text('code').notNull(),
  madeOn: date('made_on'),
  expiryOn: date('expiry_on'),
  note: text('note'),
  version: integer('version').notNull().default(1),
  createdBy: uuid('created_by').references(() => users.id),
  updatedBy: uuid('updated_by').references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** What went in or out of a lot. Append-only. Without a movement: a batch given to stock that was already held. */
export const stockLotEntries = pgTable('stock_lot_entries', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id').notNull().references(() => companies.id),
  lotId: uuid('lot_id').notNull(),
  itemId: uuid('item_id').notNull(),
  godownId: uuid('godown_id').notNull(),
  movementId: uuid('movement_id').references(() => stockMovements.id),
  direction: stockDirection('direction').notNull(),
  quantity: numeric('quantity', { precision: 18, scale: 4 }).notNull(),
  createdBy: uuid('created_by').references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
