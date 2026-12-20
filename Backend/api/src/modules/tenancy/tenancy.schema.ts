import { companyProfileExtraFields, listQuery, paginated } from '@books/shared';
import { z } from 'zod';

/**
 * Request/response Zod schemas for the tenancy module (T-0205). Response
 * shapes are defined here rather than in `@books/shared` because, unlike
 * `health`, nothing outside the API consumes them yet — promote to shared
 * only once a frontend actually imports the type (HANDOFF §6.5 precedent in
 * modules/health/health.schema.ts).
 */

const tenantStatus = z.enum(['active', 'suspended', 'closed']);

export const companyResponse = z.object({
  id: z.string().uuid(),
  partnerId: z.string().uuid().nullable(),
  caFirmId: z.string().uuid().nullable(),
  name: z.string(),
  legalName: z.string().nullable(),
  gstin: z.string().nullable(),
  pan: z.string().nullable(),
  stateCode: z.string().nullable(),
  financialYearStartMonth: z.number().int(),
  ...companyProfileExtraFields,
  status: tenantStatus,
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type CompanyResponse = z.infer<typeof companyResponse>;

export const companyListResponse = paginated(companyResponse);

/**
 * `partnerId` / `caFirmId` are accepted only for a platform-scope caller
 * creating a company on a partner's behalf; a partner-scope caller's own
 * partner is used regardless of what is sent here (tenancy.service.ts).
 * Nothing here is a company id read from the body while a header names one —
 * this is the endpoint that MINTS a company id, there is no active company
 * yet to conflict with (T-0205 AC 4).
 */
export const createCompanyBody = z.object({
  name: z.string().trim().min(1),
  legalName: z.string().trim().min(1).optional(),
  gstin: z.string().trim().min(1).optional(),
  pan: z.string().trim().min(1).optional(),
  stateCode: z.string().trim().length(2).optional(),
  financialYearStartMonth: z.number().int().min(1).max(12).optional(),
  caFirmId: z.string().uuid().optional(),
  partnerId: z.string().uuid().optional(),
});
export type CreateCompanyBody = z.infer<typeof createCompanyBody>;

export const updateCompanyBody = z.object({
  name: z.string().trim().min(1).optional(),
  legalName: z.string().trim().min(1).nullable().optional(),
  gstin: z.string().trim().min(1).nullable().optional(),
  pan: z.string().trim().min(1).nullable().optional(),
  stateCode: z.string().trim().length(2).nullable().optional(),
  financialYearStartMonth: z.number().int().min(1).max(12).optional(),
  caFirmId: z.string().uuid().nullable().optional(),
  /** The only way to retire a company — never DELETE (HANDOFF rule 10, T-0205 AC). */
  status: tenantStatus.optional(),
});
export type UpdateCompanyBody = z.infer<typeof updateCompanyBody>;

export const companyIdParams = z.object({ id: z.string().uuid() });
export type CompanyIdParams = z.infer<typeof companyIdParams>;

export const listCompaniesQuery = listQuery;

// ---------------------------------------------------------------- partners

export const partnerResponse = z.object({
  id: z.string().uuid(),
  name: z.string(),
  slug: z.string(),
  status: tenantStatus,
  createdAt: z.string(),
  updatedAt: z.string(),
});
export const partnerListResponse = paginated(partnerResponse);

export const createPartnerBody = z.object({
  name: z.string().trim().min(1),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]+$/, 'slug must be lowercase letters, digits and hyphens only'),
});
export type CreatePartnerBody = z.infer<typeof createPartnerBody>;

export const updatePartnerBody = z.object({
  name: z.string().trim().min(1).optional(),
  status: tenantStatus.optional(),
});
export type UpdatePartnerBody = z.infer<typeof updatePartnerBody>;

export const partnerIdParams = z.object({ id: z.string().uuid() });
export type PartnerIdParams = z.infer<typeof partnerIdParams>;

export const listPartnersQuery = listQuery;

// ---------------------------------------------------------------- ca_firms

export const caFirmResponse = z.object({
  id: z.string().uuid(),
  partnerId: z.string().uuid().nullable(),
  name: z.string(),
  registrationNumber: z.string().nullable(),
  status: tenantStatus,
  createdAt: z.string(),
  updatedAt: z.string(),
});
export const caFirmListResponse = paginated(caFirmResponse);

export const createCaFirmBody = z.object({
  name: z.string().trim().min(1),
  registrationNumber: z.string().trim().min(1).optional(),
  partnerId: z.string().uuid().optional(),
});
export type CreateCaFirmBody = z.infer<typeof createCaFirmBody>;

export const updateCaFirmBody = z.object({
  name: z.string().trim().min(1).optional(),
  registrationNumber: z.string().trim().min(1).nullable().optional(),
  status: tenantStatus.optional(),
});
export type UpdateCaFirmBody = z.infer<typeof updateCaFirmBody>;

export const caFirmIdParams = z.object({ id: z.string().uuid() });
export type CaFirmIdParams = z.infer<typeof caFirmIdParams>;

export const listCaFirmsQuery = listQuery;

// --------------------------------------------------------- ca_firm_clients

export const caFirmClientResponse = z.object({
  id: z.string().uuid(),
  caFirmId: z.string().uuid(),
  companyId: z.string().uuid(),
  assignedAt: z.string(),
});
export const caFirmClientListResponse = paginated(caFirmClientResponse);

/** No `companyId` field — the active company always comes from `X-Company-Id` (T-0205 AC 4). */
export const createCaFirmClientBody = z.object({ caFirmId: z.string().uuid() });

export const caFirmClientIdParams = z.object({ assignmentId: z.string().uuid() });
