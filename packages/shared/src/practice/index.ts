import { z } from 'zod';

import { companyProfileExtraFields } from '../company/profile.js';
import { listQuery, paginated } from '../pagination.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/**
 * T-0601 D12 — the practice-access contract (scope resolution, discovery,
 * engagements, staff assignment, client access). The API imports these to
 * validate and serialise; the web (T-0603) parses with the same schemas.
 *
 * Additive only: nothing here changes an existing export of this package.
 */

// ------------------------------------------------------------------ scope

export const scopeTypeValue = z.enum(['platform', 'partner', 'ca_firm', 'company']);
export type ScopeTypeValue = z.infer<typeof scopeTypeValue>;

/** The one assignment that admitted a company request (D2). `scopeId` is null only for platform. */
export const admissionVia = z.object({
  scopeType: scopeTypeValue,
  scopeId: z.string().uuid().nullable(),
});
export type AdmissionViaValue = z.infer<typeof admissionVia>;

export const admissionViaNamed = admissionVia.extend({ name: z.string() });
export type AdmissionViaNamed = z.infer<typeof admissionViaNamed>;

/** `X-Scope` request header: `platform`, `partner:<uuid>` or `ca_firm:<uuid>` (D6). */
export const SCOPE_HEADER = 'x-scope';

// -------------------------------------------------------------- discovery

const tenantStatus = z.enum(['active', 'suspended', 'closed']);

/** `GET /companies` query: `listQuery` + `via` filter. Sort fields: `name` (default), `createdAt`. */
export const discoverCompaniesQuery = listQuery.extend({
  via: scopeTypeValue.optional(),
});
export type DiscoverCompaniesQuery = z.infer<typeof discoverCompaniesQuery>;

export const discoveredCompany = z.object({
  id: z.string().uuid(),
  name: z.string(),
  legalName: z.string().nullable(),
  gstin: z.string().nullable(),
  stateCode: z.string().nullable(),
  status: tenantStatus,
  partnerId: z.string().uuid().nullable(),
  via: admissionViaNamed,
});
export type DiscoveredCompany = z.infer<typeof discoveredCompany>;
export const discoveredCompanyList = paginated(discoveredCompany);

/** `GET /companies/:id` and `POST /companies/:id/switch`: the company plus how the caller got in. */
export const companyWithVia = z.object({
  id: z.string().uuid(),
  partnerId: z.string().uuid().nullable(),
  caFirmId: z.string().uuid().nullable(),
  name: z.string(),
  legalName: z.string().nullable(),
  gstin: z.string().nullable(),
  pan: z.string().nullable(),
  stateCode: z.string().nullable(),
  financialYearStartMonth: z.number().int(),
  // T-0704, additive. Optional on the wire contract so a client parsing an older API response still works.
  ...z.object(companyProfileExtraFields).partial().shape,
  status: tenantStatus,
  createdAt: z.string(),
  updatedAt: z.string(),
  via: admissionViaNamed,
});
export type CompanyWithVia = z.infer<typeof companyWithVia>;

// -------------------------------------------------------------------- /me

export const myPermissionsResponse = z.object({
  scope: admissionVia.nullable(),
  companyId: z.string().uuid().nullable(),
  via: admissionViaNamed.nullable(),
  permissions: z.array(z.string()),
  /** Set while a support colleague reads this company with its approval: the window's end. */
  supportAccess: z.object({ expiresAt: z.string() }).nullable().optional(),
});
export type MyPermissionsResponse = z.infer<typeof myPermissionsResponse>;

export const myScopeEntry = z.object({
  scopeType: scopeTypeValue,
  scopeId: z.string().uuid().nullable(),
  name: z.string(),
  roles: z.array(z.object({ slug: z.string(), name: z.string() })),
  /** An accounting firm the platform has stopped: it stays in the list so the app can say why nothing opens. */
  stopped: z.boolean().optional(),
});
export type MyScopeEntry = z.infer<typeof myScopeEntry>;
export const myScopeList = paginated(myScopeEntry);

// ------------------------------------------------------------ engagements

export const engagementStatus = z.enum(['active', 'ended', 'revoked']);
export type EngagementStatus = z.infer<typeof engagementStatus>;

export const staffMember = z.object({
  userId: z.string().uuid(),
  fullName: z.string(),
  email: z.string(),
});
export type StaffMember = z.infer<typeof staffMember>;

export const engagement = z.object({
  id: z.string().uuid(),
  caFirmId: z.string().uuid(),
  caFirmName: z.string(),
  companyId: z.string().uuid(),
  companyName: z.string(),
  companyGstin: z.string().nullable(),
  status: engagementStatus,
  isManagingFirm: z.boolean(),
  assignedAt: z.string(),
  statusChangedAt: z.string().nullable(),
  staff: z.array(staffMember),
});
export type Engagement = z.infer<typeof engagement>;

/** `visibility: 'assigned'` when the caller lacks firm-wide reach (D3) and sees only their own assignments. */
export const engagementVisibility = z.enum(['all', 'assigned']);
export const engagementList = paginated(engagement).extend({ visibility: engagementVisibility });
export type EngagementList = z.infer<typeof engagementList>;

export const firmIdParams = z.object({ firmId: z.string().uuid() });
export const engagementParams = z.object({ firmId: z.string().uuid(), engagementId: z.string().uuid() });

/** `GET /ca-firms/:firmId/clients`. Sort fields: `companyName` (default), `assignedAt`, `status`. */
export const engagementListQuery = listQuery.extend({ status: engagementStatus.optional() });
export type EngagementListQuery = z.infer<typeof engagementListQuery>;

/** `POST /ca-firms/:firmId/clients` — same field rules as `POST /companies`. */
export const createClientBody = z.object({
  name: z.string().trim().min(1),
  legalName: z.string().trim().min(1).optional(),
  gstin: z.string().trim().min(1).optional(),
  pan: z.string().trim().min(1).optional(),
  stateCode: z.string().trim().length(2).optional(),
  financialYearStartMonth: z.number().int().min(1).max(12).optional(),
});
export type CreateClientBody = z.infer<typeof createClientBody>;

/** `POST /ca-firms/:firmId/clients/link` — partner or platform only (D9). */
export const linkClientBody = z.object({
  companyId: z.string().uuid(),
  makeManagingFirm: z.boolean().default(false),
});
export type LinkClientBody = z.infer<typeof linkClientBody>;

export const firmMember = z.object({
  userId: z.string().uuid(),
  fullName: z.string(),
  email: z.string(),
  roles: z.array(z.object({ slug: z.string(), name: z.string() })),
  firmWide: z.boolean(),
});
export type FirmMember = z.infer<typeof firmMember>;
export const firmMemberList = paginated(firmMember);

/** `PUT /ca-firms/:firmId/clients/:engagementId/staff` — replaces the whole set. */
export const setStaffBody = z.object({
  userIds: z
    .array(z.string().uuid())
    .max(200)
    .refine((ids) => new Set(ids).size === ids.length, { message: VALIDATION_CODES.ALREADY_EXISTS }),
});
export type SetStaffBody = z.infer<typeof setStaffBody>;

// ---------------------------------------------------------- client access

export const companyIdPathParams = z.object({ id: z.string().uuid() });
export const accessParams = z.object({ id: z.string().uuid(), engagementId: z.string().uuid() });

/** `GET /companies/:id/access`. */
export const accessListQuery = listQuery.extend({ status: engagementStatus.optional() });
export type AccessListQuery = z.infer<typeof accessListQuery>;

export const accessEntry = z.object({
  engagementId: z.string().uuid(),
  caFirmId: z.string().uuid(),
  caFirmName: z.string(),
  status: engagementStatus,
  isManagingFirm: z.boolean(),
  assignedAt: z.string(),
  statusChangedAt: z.string().nullable(),
  statusChangedBy: z.object({ userId: z.string().uuid(), fullName: z.string() }).nullable(),
  staff: z.array(staffMember),
});
export type AccessEntry = z.infer<typeof accessEntry>;
export const accessList = paginated(accessEntry);
export * from './year-end.js';
export * from './overview.js';
