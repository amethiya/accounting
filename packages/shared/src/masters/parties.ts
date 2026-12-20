import { z } from 'zod';

import { drCr, masterBaseFields, masterListQuery, unsignedMoneyString } from './common.js';
import { VALIDATION_CODES } from '../validation-codes.js';

export const partyType = z.enum(['customer', 'supplier', 'both']);
export type PartyType = z.infer<typeof partyType>;

/** `type=supplier` also matches a `both` party, and likewise for `customer` — see `masters.service.ts`'s `listParties` (T-0301: a "both" party must never be silently missing from either picker). */
export const listPartiesQuery = masterListQuery.extend({ type: partyType.optional() });
export type ListPartiesQuery = z.infer<typeof listPartiesQuery>;

/**
 * Format-only, matching the PRD's silence on a checksum (HANDOFF §9.9 — no
 * invented rule). A valid-FORMAT GSTIN/PAN with a wrong checksum is
 * accepted; only the shape is validated.
 */
export const gstinShape = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, VALIDATION_CODES.GSTIN_INVALID);

export const panShape = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{5}[0-9]{4}[A-Z]$/, VALIDATION_CODES.PAN_INVALID);

export const stateCodeShape = z.string().trim().regex(/^\d{2}$/, VALIDATION_CODES.STATE_CODE_INVALID);

export const partyResponse = z.object({
  ...masterBaseFields,
  name: z.string(),
  partyType,
  legalName: z.string().nullable(),
  gstin: z.string().nullable(),
  pan: z.string().nullable(),
  stateCode: z.string(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  addressLine1: z.string().nullable(),
  addressLine2: z.string().nullable(),
  city: z.string().nullable(),
  pincode: z.string().nullable(),
  openingBalance: unsignedMoneyString,
  openingDrCr: drCr,
  creditDays: z.number().int().nullable(),
  /** T-1301 D10 (Q-ACC-08 A): optional. Masters stores it; Sales warns with it and never blocks. */
  creditLimit: unsignedMoneyString.nullable(),
  /** Always set — every party gets a control ledger auto-created at creation. Never client-supplied (T-0301). */
  ledgerId: z.string().uuid().nullable(),
});
export type PartyResponse = z.infer<typeof partyResponse>;

/**
 * `ledgerId` is deliberately NOT a field here — the service creates the
 * control ledger under *Sundry Debtors* (customer/both) or *Sundry
 * Creditors* (supplier) and links it, inside the same transaction as this
 * insert, using `recordOn` for both audit rows (T-0301).
 */
export const createPartyBody = z.object({
  name: z.string().trim().min(1),
  partyType,
  legalName: z.string().trim().min(1).optional(),
  gstin: gstinShape.optional(),
  pan: panShape.optional(),
  stateCode: stateCodeShape,
  phone: z.string().trim().min(1).optional(),
  email: z.string().trim().email().optional(),
  addressLine1: z.string().trim().min(1).optional(),
  addressLine2: z.string().trim().min(1).optional(),
  city: z.string().trim().min(1).optional(),
  pincode: z.string().trim().min(1).optional(),
  openingBalance: unsignedMoneyString.optional(),
  openingDrCr: drCr.optional(),
  creditDays: z.number().int().min(0).optional(),
  creditLimit: unsignedMoneyString.nullable().optional(),
});
export type CreatePartyBody = z.infer<typeof createPartyBody>;

/** `.strict()` so sending `status` (or any other unknown field) here is a real `400 VALIDATION_FAILED`, not a silent no-op. */
export const updatePartyBody = z
  .object({
    name: z.string().trim().min(1).optional(),
    partyType: partyType.optional(),
    legalName: z.string().trim().min(1).nullable().optional(),
    gstin: gstinShape.nullable().optional(),
    pan: panShape.nullable().optional(),
    stateCode: stateCodeShape.optional(),
    phone: z.string().trim().min(1).nullable().optional(),
    email: z.string().trim().email().nullable().optional(),
    addressLine1: z.string().trim().min(1).nullable().optional(),
    addressLine2: z.string().trim().min(1).nullable().optional(),
    city: z.string().trim().min(1).nullable().optional(),
    pincode: z.string().trim().min(1).nullable().optional(),
    openingBalance: unsignedMoneyString.optional(),
    openingDrCr: drCr.optional(),
    creditDays: z.number().int().min(0).nullable().optional(),
    creditLimit: unsignedMoneyString.nullable().optional(),
  })
  .strict();
export type UpdatePartyBody = z.infer<typeof updatePartyBody>;
