import { companyEntityType, gstinShape } from '@books/shared';
import type { CompanyEntityType, CompanyProfile, UpdateCompanyProfileBody } from '@books/shared';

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

/** A complete GSTIN holds the state (characters 1-2) and the PAN (3-12): fill them in, but never over something typed. */
export function fillFromGstin(patch: Partial<ProfileFormValues>, values: ProfileFormValues): Partial<ProfileFormValues> {
  if (!patch.gstin || !gstinShape.safeParse(patch.gstin).success) return patch;
  return {
    ...patch,
    ...(values.stateCode === '' ? { stateCode: patch.gstin.slice(0, 2) } : {}),
    ...(values.pan === '' ? { pan: patch.gstin.slice(2, 12) } : {}),
  };
}

export function gstinMatchesState({ gstin, stateCode }: ProfileFormValues): boolean {
  return !gstinShape.safeParse(gstin).success || stateCode === '' || gstin.startsWith(stateCode);
}

export function gstinMatchesPan({ gstin, pan }: ProfileFormValues): boolean {
  return !gstinShape.safeParse(gstin).success || pan.length !== 10 || gstin.slice(2, 12) === pan;
}
