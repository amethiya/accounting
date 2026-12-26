import { VALIDATION_CODES, createPartyBody, gstinShape, partyDetailProblems, updatePartyBody } from '@books/shared';
import type { CreatePartyBody, DrCr, PartyResponse, PartyType, UpdatePartyBody } from '@books/shared';
import { z } from 'zod';

import { zodIssueToken } from '../../../shared/i18n/index.js';

export interface PartyFormValues {
  name: string;
  partyType: PartyType;
  legalName: string;
  gstin: string;
  pan: string;
  stateCode: string;
  phone: string;
  email: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  pincode: string;
  openingBalance: string;
  openingDrCr: DrCr;
  creditDays: string;
  /** Optional, customers and both-type parties only; blank = no limit (T-1314 D3). A decimal string, never a number. */
  creditLimit: string;
  alias: string;
  uin: string;
  cin: string;
  udyamNumber: string;
  bankName: string;
  bankAccountNumber: string;
  bankIfsc: string;
}

export function blankPartyFormValues(defaultPartyType: PartyType): PartyFormValues {
  return {
    name: '',
    partyType: defaultPartyType,
    legalName: '',
    gstin: '',
    pan: '',
    stateCode: '',
    phone: '',
    email: '',
    addressLine1: '',
    addressLine2: '',
    city: '',
    pincode: '',
    openingBalance: '0.00',
    // The API's own default (open question #44 — a supplier defaulting to Cr is the conventional
    // reading, but that's an accounting judgement call HANDOFF §9.9 says to ask about first).
    openingDrCr: 'dr',
    creditDays: '',
    creditLimit: '',
    alias: '',
    uin: '',
    cin: '',
    udyamNumber: '',
    bankName: '',
    bankAccountNumber: '',
    bankIfsc: '',
  };
}

export function partyToFormValues(party: PartyResponse): PartyFormValues {
  return {
    name: party.name,
    partyType: party.partyType,
    legalName: party.legalName ?? '',
    gstin: party.gstin ?? '',
    pan: party.pan ?? '',
    stateCode: party.stateCode,
    phone: party.phone ?? '',
    email: party.email ?? '',
    addressLine1: party.addressLine1 ?? '',
    addressLine2: party.addressLine2 ?? '',
    city: party.city ?? '',
    pincode: party.pincode ?? '',
    openingBalance: party.openingBalance,
    openingDrCr: party.openingDrCr,
    creditDays: party.creditDays === null ? '' : String(party.creditDays),
    creditLimit: party.creditLimit ?? '',
    alias: party.alias ?? '',
    uin: party.uin ?? '',
    cin: party.cin ?? '',
    udyamNumber: party.udyamNumber ?? '',
    bankName: party.bankName ?? '',
    bankAccountNumber: party.bankAccountNumber ?? '',
    bankIfsc: party.bankIfsc ?? '',
  };
}

/** `''` -> `undefined` on create, `''` -> `null` on update, for every nullable-optional field (T-0311 WP-E1's form-only preprocessing rule). */
function emptyToAbsent<M extends 'create' | 'edit'>(
  mode: M,
  value: string,
): M extends 'create' ? string | undefined : string | null {
  const trimmed = value.trim();
  if (trimmed !== '') {
    return trimmed as never;
  }
  return (mode === 'create' ? undefined : null) as never;
}

/** Builds the exact payload shape `createPartyBody`/`updatePartyBody` validate, for both the live superRefine check and the real submit. */
export function partyFormValuesToPayload(
  values: PartyFormValues,
  mode: 'create' | 'edit',
): Record<string, unknown> {
  const creditDays = values.creditDays.trim();
  // A supplier has no credit limit: whatever the field holds is not sent.
  const creditLimit = values.partyType === 'supplier' ? '' : values.creditLimit.trim();
  return {
    name: values.name.trim(),
    partyType: values.partyType,
    legalName: emptyToAbsent(mode, values.legalName),
    gstin: emptyToAbsent(mode, values.gstin.toUpperCase()),
    pan: emptyToAbsent(mode, values.pan.toUpperCase()),
    stateCode: values.stateCode,
    phone: emptyToAbsent(mode, values.phone),
    email: emptyToAbsent(mode, values.email),
    addressLine1: emptyToAbsent(mode, values.addressLine1),
    addressLine2: emptyToAbsent(mode, values.addressLine2),
    city: emptyToAbsent(mode, values.city),
    pincode: emptyToAbsent(mode, values.pincode),
    openingBalance: values.openingBalance,
    openingDrCr: values.openingDrCr,
    creditDays: creditDays === '' ? (mode === 'create' ? undefined : null) : Number.parseInt(creditDays, 10),
    creditLimit: creditLimit === '' ? (mode === 'create' ? undefined : null) : creditLimit,
    alias: emptyToAbsent(mode, values.alias),
    uin: emptyToAbsent(mode, values.uin),
    cin: emptyToAbsent(mode, values.cin),
    udyamNumber: emptyToAbsent(mode, values.udyamNumber),
    bankName: emptyToAbsent(mode, values.bankName),
    bankAccountNumber: emptyToAbsent(mode, values.bankAccountNumber),
    bankIfsc: emptyToAbsent(mode, values.bankIfsc),
  };
}

export function partyCreatePayload(values: PartyFormValues): CreatePartyBody {
  return createPartyBody.parse(partyFormValuesToPayload(values, 'create'));
}

export function partyUpdatePayload(values: PartyFormValues): UpdatePartyBody {
  return updatePartyBody.parse(partyFormValuesToPayload(values, 'edit'));
}

/**
 * Client-side validation that mirrors the API exactly (T-0311 WP-E1): every
 * issue `createPartyBody`/`updatePartyBody` would raise is re-attached to
 * the matching form field, plus the UI-only GSTIN<->state mirror rule (no
 * checksum — a valid-*format* GSTIN with the wrong checksum is accepted,
 * same as the API).
 */
export function buildPartyFormSchema(mode: 'create' | 'edit') {
  return z
    .object({
      name: z.string(),
      partyType: z.enum(['customer', 'supplier', 'both']),
      legalName: z.string(),
      gstin: z.string(),
      pan: z.string(),
      stateCode: z.string(),
      phone: z.string(),
      email: z.string(),
      addressLine1: z.string(),
      addressLine2: z.string(),
      city: z.string(),
      pincode: z.string(),
      openingBalance: z.string(),
      openingDrCr: z.enum(['dr', 'cr']),
      creditDays: z.string(),
      creditLimit: z.string(),
      alias: z.string(),
      uin: z.string(),
      cin: z.string(),
      udyamNumber: z.string(),
      bankName: z.string(),
      bankAccountNumber: z.string(),
      bankIfsc: z.string(),
    })
    .superRefine((values, ctx) => {
      const payload = partyFormValuesToPayload(values, mode);
      const result = (mode === 'create' ? createPartyBody : updatePartyBody).safeParse(payload);
      if (!result.success) {
        for (const issue of result.error.issues) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: zodIssueToken(issue), path: issue.path });
        }
      }

      const wrong = new Set(result.success ? [] : result.error.issues.map((issue) => issue.path[0]));
      if (!wrong.has('gstin') && !wrong.has('pan')) {
        const pan = values.pan.trim().toUpperCase();
        for (const problem of partyDetailProblems({ gstin: values.gstin.trim().toUpperCase(), pan, stateCode: values.stateCode, pincode: values.pincode.trim() })) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: problem.code, path: [problem.field] });
        }
      }

      const gstin = values.gstin.trim().toUpperCase();
      const stateCode = values.stateCode.trim();
      if (gstin && stateCode && gstinShape.safeParse(gstin).success) {
        const gstinStateCode = gstin.slice(0, 2);
        if (gstinStateCode !== stateCode) {
          const message = VALIDATION_CODES.GSTIN_STATE_MISMATCH;
          ctx.addIssue({ code: z.ZodIssueCode.custom, message, path: ['gstin'] });
          ctx.addIssue({ code: z.ZodIssueCode.custom, message, path: ['stateCode'] });
        }
      }
    });
}
