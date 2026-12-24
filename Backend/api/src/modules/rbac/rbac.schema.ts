import { z } from 'zod';

import { allPermissionKeys, type PermissionKey } from '../../db/seeds/permission-matrix.js';

/**
 * Every request/response shape for the rbac module (HANDOFF §6.5: Zod is the
 * single source for validation + types). Permission keys are always checked
 * against `allPermissionKeys()` — the permission matrix is the one source of
 * truth for the key space; nothing here hard-codes a key or a role.
 */

const KNOWN_PERMISSION_KEYS = new Set<string>(allPermissionKeys());

/** A permission key that actually exists in the seeded matrix. */
export const permissionKeySchema = z.string().refine((value): value is PermissionKey => KNOWN_PERMISSION_KEYS.has(value), {
  message: 'Unknown permission key.',
});

export const scopeTypeSchema = z.enum(['platform', 'partner', 'ca_firm', 'company']);

/**
 * A `platform` scope has no scope id; every other scope requires one.
 *
 * The constraint spells out `scopeId?: string | null | undefined` rather than
 * `scopeId?: string | null` because `exactOptionalPropertyTypes` treats those
 * as different types, and the two call sites below produce different zod
 * output shapes: `.nullable().optional()` infers `string | null | undefined`,
 * `.optional()` alone infers `string | undefined` — both must satisfy this
 * constraint, so it has to be the union of both.
 */
function requireScopeIdConsistency<
  T extends { scopeType: z.infer<typeof scopeTypeSchema>; scopeId?: string | null | undefined },
>(data: T, ctx: z.RefinementCtx): void {
  if (data.scopeType === 'platform') {
    if (data.scopeId !== undefined && data.scopeId !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'scopeId must be omitted for platform scope.',
        path: ['scopeId'],
      });
    }
    return;
  }
  if (!data.scopeId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'scopeId is required for this scope type.',
      path: ['scopeId'],
    });
  }
}

// ---------------------------------------------------------------- responses

export const permissionResponseSchema = z.object({
  id: z.string().uuid(),
  key: z.string(),
  module: z.string(),
  action: z.string(),
  description: z.string().nullable(),
});
export type PermissionResponse = z.infer<typeof permissionResponseSchema>;

export const roleResponseSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  slug: z.string(),
  scopeType: scopeTypeSchema,
  isSystem: z.boolean(),
  partnerId: z.string().uuid().nullable(),
  description: z.string().nullable(),
});
export type RoleResponse = z.infer<typeof roleResponseSchema>;

export const roleWithPermissionsResponseSchema = roleResponseSchema.extend({
  permissions: z.array(permissionKeySchema),
});
export type RoleWithPermissionsResponse = z.infer<typeof roleWithPermissionsResponseSchema>;

export const assignmentResponseSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  roleId: z.string().uuid(),
  scopeType: scopeTypeSchema,
  scopeId: z.string().uuid().nullable(),
  createdAt: z.date(),
});
export type AssignmentResponse = z.infer<typeof assignmentResponseSchema>;

export const effectivePermissionsResponseSchema = z.object({
  userId: z.string().uuid(),
  scopeType: scopeTypeSchema,
  scopeId: z.string().uuid().nullable(),
  permissions: z.array(permissionKeySchema),
});
export type EffectivePermissionsResponse = z.infer<typeof effectivePermissionsResponseSchema>;

// ------------------------------------------------------------------ params

export const roleParamsSchema = z.object({ roleId: z.string().uuid() });
export type RoleParams = z.infer<typeof roleParamsSchema>;

export const userParamsSchema = z.object({ userId: z.string().uuid() });
export type UserParams = z.infer<typeof userParamsSchema>;

export const assignmentParamsSchema = z.object({
  userId: z.string().uuid(),
  assignmentId: z.string().uuid(),
});
export type AssignmentParams = z.infer<typeof assignmentParamsSchema>;

// -------------------------------------------------------------------- body

export const updateRolePermissionsBodySchema = z.object({
  permissionKeys: z.array(permissionKeySchema),
});
export type UpdateRolePermissionsBody = z.infer<typeof updateRolePermissionsBodySchema>;

export const assignRoleBodySchema = z
  .object({
    roleId: z.string().uuid(),
    scopeType: scopeTypeSchema,
    scopeId: z.string().uuid().nullable().optional(),
  })
  .superRefine(requireScopeIdConsistency);
export type AssignRoleBody = z.infer<typeof assignRoleBodySchema>;

// ------------------------------------------------------------- querystring

export const effectivePermissionsQuerySchema = z
  .object({
    scopeType: scopeTypeSchema,
    scopeId: z.string().uuid().optional(),
  })
  .superRefine(requireScopeIdConsistency);
export type EffectivePermissionsQuery = z.infer<typeof effectivePermissionsQuerySchema>;
