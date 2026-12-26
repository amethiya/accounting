import { z } from 'zod';

import { accountNumberShape, ifscShape } from './bank-accounts.js';
import { drCr, masterBaseFields, masterListQuery, unsignedMoneyString } from './common.js';
import { FOREIGN_STATE_CODE, GST_STATE_CODES } from './indian-states.js';
import { VALIDATION_CODES, type ValidationCode } from '../validation-codes.js';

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

export const stateCodeShape = z.string().trim().refine((code) => GST_STATE_CODES.has(code), VALIDATION_CODES.STATE_CODE_INVALID);

/** A UN body or embassy's GST number. */
export const uinShape = z.string().trim().toUpperCase().regex(/^\d{4}[A-Z]{3}\d{5}[0-9A-Z]{3}$/, VALIDATION_CODES.FORMAT_INVALID);
/** A company's registration number with the Ministry of Corporate Affairs. */
export const cinShape = z.string().trim().toUpperCase().regex(/^[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}$/, VALIDATION_CODES.FORMAT_INVALID);
/** Registration as a micro, small or medium business. */
export const udyamShape = z.string().trim().toUpperCase().regex(/^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/, VALIDATION_CODES.FORMAT_INVALID);

export const pincodeShape = z.string().trim().regex(/^[1-9][0-9]{5}$/, VALIDATION_CODES.PINCODE_INVALID);
export const phoneShape = z.string().trim().regex(/^\+?[0-9]{10,15}$/, VALIDATION_CODES.PHONE_INVALID);

/** A party's name, address line and the like. */
const partyText = z.string().trim().min(1).max(200);
const partyEmail = z.string().trim().max(254).email();
/** Kept the way it was typed: spaces, dashes and brackets are how people write a number. */
const partyPhone = z
  .string()
  .trim()
  .min(1)
  .max(30)
  .refine((v) => /^\+?\d{8,15}$/.test(v.replace(/[\s()-]/g, '')), VALIDATION_CODES.PHONE_INVALID);
/** A short name people type to find the record. */
export const partyAlias = z.string().trim().min(1).max(60);
const creditDaysCount = z.number().int().min(0).max(999);

/**
 * What must agree between a party's own details: the PAN is inside the GSTIN (characters 3 to 12), and an address in
 * India has an Indian PIN code. Format properties, not tax rules. The API and the form both ask this.
 */
export function partyDetailProblems(party: {
  gstin?: string | null | undefined;
  pan?: string | null | undefined;
  stateCode?: string | undefined;
  pincode?: string | null | undefined;
}): Array<{ field: 'pan' | 'pincode'; code: ValidationCode }> {
  const problems: Array<{ field: 'pan' | 'pincode'; code: ValidationCode }> = [];
  if (party.gstin && party.pan && party.gstin.slice(2, 12) !== party.pan) problems.push({ field: 'pan', code: VALIDATION_CODES.GSTIN_PAN_MISMATCH });
  if (party.pincode && party.stateCode !== FOREIGN_STATE_CODE && !pincodeShape.safeParse(party.pincode).success) {
    problems.push({ field: 'pincode', code: VALIDATION_CODES.PINCODE_INVALID });
  }
  return problems;
}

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
  alias: z.string().nullable(),
  uin: z.string().nullable(),
  cin: z.string().nullable(),
  udyamNumber: z.string().nullable(),
  bankName: z.string().nullable(),
  bankAccountNumber: z.string().nullable(),
  bankIfsc: z.string().nullable(),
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
  name: partyText,
  partyType,
  legalName: partyText.optional(),
  gstin: gstinShape.optional(),
  pan: panShape.optional(),
  stateCode: stateCodeShape,
  phone: partyPhone.optional(),
  email: partyEmail.optional(),
  addressLine1: partyText.optional(),
  addressLine2: partyText.optional(),
  city: partyText.optional(),
  pincode: z.string().trim().min(1).max(12).optional(),
  openingBalance: unsignedMoneyString.optional(),
  openingDrCr: drCr.optional(),
  creditDays: creditDaysCount.optional(),
  creditLimit: unsignedMoneyString.nullable().optional(),
  alias: partyAlias.optional(),
  uin: uinShape.optional(),
  cin: cinShape.optional(),
  udyamNumber: udyamShape.optional(),
  bankName: partyText.optional(),
  bankAccountNumber: accountNumberShape.optional(),
  bankIfsc: ifscShape.optional(),
});
export type CreatePartyBody = z.infer<typeof createPartyBody>;

/** `.strict()` so sending `status` (or any other unknown field) here is a real `400 VALIDATION_FAILED`, not a silent no-op. */
export const updatePartyBody = z
  .object({
    name: partyText.optional(),
    partyType: partyType.optional(),
    legalName: partyText.nullable().optional(),
    gstin: gstinShape.nullable().optional(),
    pan: panShape.nullable().optional(),
    stateCode: stateCodeShape.optional(),
    phone: partyPhone.nullable().optional(),
    email: partyEmail.nullable().optional(),
    addressLine1: partyText.nullable().optional(),
    addressLine2: partyText.nullable().optional(),
    city: partyText.nullable().optional(),
    pincode: z.string().trim().min(1).max(12).nullable().optional(),
    openingBalance: unsignedMoneyString.optional(),
    openingDrCr: drCr.optional(),
    creditDays: creditDaysCount.nullable().optional(),
    creditLimit: unsignedMoneyString.nullable().optional(),
    alias: partyAlias.nullable().optional(),
    uin: uinShape.nullable().optional(),
    cin: cinShape.nullable().optional(),
    udyamNumber: udyamShape.nullable().optional(),
    bankName: partyText.nullable().optional(),
    bankAccountNumber: accountNumberShape.nullable().optional(),
    bankIfsc: ifscShape.nullable().optional(),
  })
  .strict();
export type UpdatePartyBody = z.infer<typeof updatePartyBody>;
