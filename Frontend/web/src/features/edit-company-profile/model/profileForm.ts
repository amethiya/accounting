import { companyEntityType, updateCompanyProfileBody } from '@books/shared';
import type { CompanyEntityType, CompanyProfile, UpdateCompanyProfileBody } from '@books/shared';
import type { FieldErrors, Resolver } from 'react-hook-form';

import { encodeFieldIssue, zodIssueToken } from '../../../shared/i18n/index.js';

/** Every field is text in the form; `toPutBody` turns it into the typed body. */
export interface ProfileFormValues {
  name: string;
  legalName: string;
  gstin: string;
  pan: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  stateCode: string;
  pincode: string;
  phone: string;
  email: string;
  financialYearStartMonth: string;
  entityType: string;
}

/** Marks the one client-side error that has no validation code; rendered as `company:error.gstinPanMismatch`. */
export const GSTIN_PAN_MISMATCH = 'local:gstinPanMismatch';

export const PROFILE_FIELDS = [
  'name',
  'legalName',
  'gstin',
  'pan',
  'addressLine1',
  'addressLine2',
  'city',
  'stateCode',
  'pincode',
  'phone',
  'email',
  'financialYearStartMonth',
  'entityType',
] as const satisfies ReadonlyArray<keyof ProfileFormValues>;

export function toFormValues(profile: CompanyProfile): ProfileFormValues {
  return {
    name: profile.name,
    legalName: profile.legalName ?? '',
    gstin: profile.gstin ?? '',
    pan: profile.pan ?? '',
    addressLine1: profile.addressLine1 ?? '',
    addressLine2: profile.addressLine2 ?? '',
    city: profile.city ?? '',
    stateCode: profile.stateCode ?? '',
    pincode: profile.pincode ?? '',
    phone: profile.phone ?? '',
    email: profile.email ?? '',
    financialYearStartMonth: String(profile.financialYearStartMonth),
    entityType: profile.entityType ?? '',
  };
}

const orNull = (value: string): string | null => (value.trim() === '' ? null : value.trim());

/**
 * `PUT` replaces the profile, so this is always the WHOLE body: an optional field left empty goes
 * out as `null` (cleared on purpose), never omitted (T-0706, T-0704 handoff).
 */
export function toPutBody(values: ProfileFormValues): UpdateCompanyProfileBody {
  const entity = companyEntityType.safeParse(values.entityType);
  return {
    name: values.name.trim(),
    legalName: orNull(values.legalName),
    gstin: orNull(values.gstin)?.toUpperCase() ?? null,
    pan: orNull(values.pan)?.toUpperCase() ?? null,
    addressLine1: values.addressLine1.trim(),
    addressLine2: orNull(values.addressLine2),
    city: orNull(values.city),
    stateCode: values.stateCode.trim(),
    pincode: values.pincode.trim(),
    phone: values.phone.trim(),
    email: values.email.trim(),
    financialYearStartMonth: Number(values.financialYearStartMonth),
    currency: 'INR',
    entityType: entity.success ? (entity.data satisfies CompanyEntityType) : null,
  };
}

/** The shared Zod schema (one catalogue of messages for client and server, D2) plus the two cross-field checks, shown before submit. */
export const profileResolver: Resolver<ProfileFormValues> = (values) => {
  const body = toPutBody(values);
  const errors: Record<string, { type: string; message: string }> = {};
  const parsed = updateCompanyProfileBody.safeParse(body);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? '');
      if (key && !errors[key]) errors[key] = { type: 'validation', message: zodIssueToken(issue) };
    }
  }
  const gstin = body.gstin ?? null;
  if (gstin && !errors.gstin) {
    if (/^\d{2}/.test(gstin) && body.stateCode && !errors.stateCode && gstin.slice(0, 2) !== body.stateCode) {
      const message = encodeFieldIssue({ code: 'GSTIN_STATE_MISMATCH' });
      errors.gstin = { type: 'validation', message };
      errors.stateCode = { type: 'validation', message };
    } else if (body.pan && !errors.pan && gstin.length === 15 && gstin.slice(2, 12) !== body.pan) {
      errors.gstin = { type: 'validation', message: GSTIN_PAN_MISMATCH };
      errors.pan = { type: 'validation', message: GSTIN_PAN_MISMATCH };
    }
  }
  if (Object.keys(errors).length > 0) return { values: {}, errors: errors as FieldErrors<ProfileFormValues> };
  return { values, errors: {} };
};
