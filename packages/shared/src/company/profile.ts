import { z } from 'zod';

import { gstinShape, panShape, stateCodeShape } from '../masters/parties.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/**
 * The company profile (T-0704, PRD §4.1 company form). Validation is
 * structural only (D6): these are format properties of the identifiers, not
 * tax rules (HANDOFF §9.9). Cross-field rules (GSTIN vs state, GSTIN vs PAN)
 * live in the service because they raise typed 422 reasons.
 */

/** Q-ACC-07 A's list. Optional now; M11 will require it before closing a year. */
export const companyEntityType = z.enum(['proprietorship', 'partnership', 'llp', 'private_limited', 'public_limited']);
export type CompanyEntityType = z.infer<typeof companyEntityType>;

export const pincodeShape = z.string().trim().regex(/^[1-9][0-9]{5}$/, VALIDATION_CODES.PINCODE_INVALID);
export const phoneShape = z.string().trim().regex(/^\+?[0-9]{10,15}$/, VALIDATION_CODES.PHONE_INVALID);
const emailShape = z.string().trim().max(254).email(VALIDATION_CODES.EMAIL_INVALID);
const textShape = z.string().trim().min(1).max(200);

/** Wire names of the fields PRD §4.1 marks required; `completeness.missing` lists these. */
export const COMPANY_PROFILE_REQUIRED_FIELDS = [
  'name',
  'addressLine1',
  'stateCode',
  'pincode',
  'phone',
  'email',
  'financialYearStartMonth',
] as const;
export type CompanyProfileRequiredField = (typeof COMPANY_PROFILE_REQUIRED_FIELDS)[number];

export const companyLogoRef = z.object({
  url: z.string(),
  contentType: z.string(),
  updatedAt: z.string(),
});
export type CompanyLogoRef = z.infer<typeof companyLogoRef>;

/** The T-0704 columns, additive on `GET /companies/:id` and the company response (AC 6). */
export const companyProfileExtraFields = {
  addressLine1: z.string().nullable(),
  addressLine2: z.string().nullable(),
  city: z.string().nullable(),
  pincode: z.string().nullable(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  currency: z.literal('INR'),
  entityType: companyEntityType.nullable(),
};

export const companyProfile = z.object({
  id: z.string().uuid(),
  name: z.string(),
  legalName: z.string().nullable(),
  gstin: z.string().nullable(),
  pan: z.string().nullable(),
  addressLine1: z.string().nullable(),
  addressLine2: z.string().nullable(),
  city: z.string().nullable(),
  stateCode: z.string().nullable(),
  pincode: z.string().nullable(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  financialYearStartMonth: z.number().int(),
  currency: z.literal('INR'),
  entityType: companyEntityType.nullable(),
  logo: companyLogoRef.nullable(),
  completeness: z.object({ missing: z.array(z.string()) }),
  updatedAt: z.string(),
});
export type CompanyProfile = z.infer<typeof companyProfile>;

/**
 * `PUT /companies/:id/profile` replaces the profile: the required fields must
 * be present, and an optional field left out is cleared (set to null).
 */
export const updateCompanyProfileBody = z
  .object({
    name: textShape,
    legalName: textShape.nullable().optional(),
    gstin: gstinShape.nullable().optional(),
    pan: panShape.nullable().optional(),
    addressLine1: textShape,
    addressLine2: textShape.nullable().optional(),
    city: textShape.nullable().optional(),
    stateCode: stateCodeShape,
    pincode: pincodeShape,
    phone: phoneShape,
    email: emailShape,
    financialYearStartMonth: z.number().int().min(1).max(12),
    currency: z.literal('INR').optional(),
    entityType: companyEntityType.nullable().optional(),
  })
  .strict();
export type UpdateCompanyProfileBody = z.infer<typeof updateCompanyProfileBody>;

/** Which required fields are still empty. Pure, so the API and a form can agree. */
export function missingProfileFields(profile: {
  [K in CompanyProfileRequiredField]: string | number | null | undefined;
}): CompanyProfileRequiredField[] {
  return COMPANY_PROFILE_REQUIRED_FIELDS.filter((field) => {
    const value = profile[field];
    return value === null || value === undefined || (typeof value === 'string' && value.trim() === '');
  });
}
