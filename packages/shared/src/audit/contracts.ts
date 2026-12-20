import { z } from 'zod';

/**
 * T-4701 - shared audit-log contracts (both portals, the API and the export). Dates are Asia/Kolkata calendar
 * days (`YYYY-MM-DD`). The audit table is insert-only (HANDOFF 9.3): every contract here is a read shape.
 */

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

export const AUDIT_SCOPE_TYPES = ['platform', 'partner', 'ca_firm', 'company'] as const;
export const auditScopeType = z.enum(AUDIT_SCOPE_TYPES);
export type AuditScopeType = z.infer<typeof auditScopeType>;

/** The filters shared by the list, the facets window and the export. All optional, AND-ed. */
export const auditFilters = z.object({
  fromDate: isoDay.optional(),
  toDate: isoDay.optional(),
  /** Legacy ISO-datetime bounds, kept for compatibility. */
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  actorUserId: z.string().uuid().optional(),
  action: z.string().min(1).max(120).optional(),
  actionPrefix: z.string().min(1).max(120).optional(),
  entityType: z.string().min(1).max(120).optional(),
  entityId: z.string().min(1).max(120).optional(),
  requestId: z.string().min(1).max(120).optional(),
  /** Platform scope only; ignored elsewhere. */
  companyId: z.string().uuid().optional(),
  scopeType: auditScopeType.optional(),
});
export type AuditFilters = z.infer<typeof auditFilters>;

export const auditListQuery = auditFilters.extend({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});
export type AuditListQuery = z.infer<typeof auditListQuery>;

export const auditActor = z.object({ id: z.string(), name: z.string().nullable(), email: z.string().nullable() });
export type AuditActor = z.infer<typeof auditActor>;

export const auditEntryView = z.object({
  id: z.string(),
  occurredAt: z.string(),
  actorUserId: z.string().nullable(),
  /** Null = system / background job. */
  actor: auditActor.nullable(),
  actorIp: z.string().nullable(),
  requestId: z.string().nullable(),
  scopeType: z.string(),
  scopeId: z.string().nullable(),
  companyId: z.string().nullable(),
  /** Filled in platform scope only. */
  companyName: z.string().nullable(),
  action: z.string(),
  entityType: z.string().nullable(),
  entityId: z.string().nullable(),
  summary: z.record(z.string(), z.unknown()).nullable(),
  detailsHidden: z.boolean(),
  hasDiff: z.boolean(),
});
export type AuditEntryView = z.infer<typeof auditEntryView>;

export const auditListResponse = z.object({
  data: z.array(auditEntryView),
  page: z.number().int(),
  pageSize: z.number().int(),
  total: z.number().int(),
  totalPages: z.number().int(),
});
export type AuditListResponse = z.infer<typeof auditListResponse>;

export const AUDIT_DIFF_CHANGES = ['changed', 'added', 'removed', 'value'] as const;
export const auditDiffRow = z.object({
  field: z.string(),
  from: z.string().nullable(),
  to: z.string().nullable(),
  change: z.enum(AUDIT_DIFF_CHANGES),
  /** True when only the field name is known (platform view of company entries, or a names-only writer). */
  valuesWithheld: z.boolean(),
});
export type AuditDiffRow = z.infer<typeof auditDiffRow>;

export const auditDetailResponse = z.object({
  entry: auditEntryView,
  diff: z.array(auditDiffRow),
  /** Other visible rows carrying the same non-null request id. */
  sameRequestCount: z.number().int(),
});
export type AuditDetailResponse = z.infer<typeof auditDetailResponse>;

export const auditIdParams = z.object({ id: z.string().regex(/^\d{1,19}$/) });

export const auditFacetsQuery = z.object({ fromDate: isoDay.optional(), toDate: isoDay.optional() });
export type AuditFacetsQuery = z.infer<typeof auditFacetsQuery>;

export const auditFacetsResponse = z.object({
  actions: z.array(z.string()),
  entityTypes: z.array(z.string()),
  actors: z.array(auditActor),
  /** Platform scope only. */
  scopeTypes: z.array(z.string()).optional(),
});
export type AuditFacetsResponse = z.infer<typeof auditFacetsResponse>;

/** Owned by T-4702; declared here so the portals compile against one file. */
export const auditExportRequest = z.object({
  format: z.enum(['csv', 'xlsx']),
  confirmed: z.boolean(),
  filters: auditFilters,
});
export type AuditExportRequest = z.infer<typeof auditExportRequest>;
