/**
 * Shared vocabulary for the masters module (T-0301).
 *
 * `MasterEntityType` is the `entityType` value written on every audit row
 * this module produces — a fixed union declared once here, not a free
 * string at each of the 40 route call sites (see `masters.service.ts`'s
 * audit calls and HANDOFF §9.3).
 */
export const MASTER_ENTITY_TYPES = [
  'ledger_group',
  'ledger',
  'party',
  'item',
  'bank_account',
  'tax_rate',
  'hsn_code',
  'expense_category',
  'cost_centre',
  'item_group',
] as const;

export type MasterEntityType = (typeof MASTER_ENTITY_TYPES)[number];

export type MasterStatus = 'active' | 'inactive';
