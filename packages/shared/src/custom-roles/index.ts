import { z } from 'zod';

/**
 * M48 - custom roles: roles a company or a CA firm makes for its own people, and the built-in roles a partner offers its
 * clients. A permission key is `<module>.<action>`; the server decides which ones a person may put into a role.
 */
export const CUSTOM_ROLES_MAX = 50;
/** The usual order of the columns when a role is shown as a table. */
export const PERMISSION_ACTIONS = ['view', 'create', 'edit', 'delete', 'approve', 'export', 'print', 'share'] as const;
export type PermissionActionKey = (typeof PERMISSION_ACTIONS)[number];

const permissionKey = z.string().regex(/^[a-z_]+\.[a-z]+$/).max(60);

export const customRoleBody = z
  .object({
    name: z.string().trim().min(1).max(60),
    description: z.string().trim().max(200).default(''),
    permissionKeys: z.array(permissionKey).min(1).max(400),
  })
  .strict();
export type CustomRoleBody = z.infer<typeof customRoleBody>;

/** `basedOnRoleId` only records where the copy started; the permissions are always the ones sent. */
export const createCustomRoleBody = customRoleBody.extend({ basedOnRoleId: z.string().uuid().nullable().default(null) }).strict();
export type CreateCustomRoleBody = z.infer<typeof createCustomRoleBody>;
export const updateCustomRoleBody = customRoleBody.extend({ expectedVersion: z.number().int().min(1) }).strict();
export type UpdateCustomRoleBody = z.infer<typeof updateCustomRoleBody>;

export const companyRoleParams = z.object({ id: z.string().uuid() });
export const companyRoleIdParams = companyRoleParams.extend({ roleId: z.string().uuid() });
export const caFirmRoleParams = z.object({ firmId: z.string().uuid() });
export const caFirmRoleIdParams = caFirmRoleParams.extend({ roleId: z.string().uuid() });
export const partnerClientRoleParams = z.object({ partnerId: z.string().uuid() });

export const roleCatalogueItem = z.object({
  id: z.string().uuid(),
  name: z.string(),
  description: z.string().nullable(),
  /** `built_in`: comes with the product. `shared`: made by the partner. `own`: made here, the only kind that can be changed here. */
  kind: z.enum(['built_in', 'shared', 'own']),
  basedOnName: z.string().nullable(),
  permissionKeys: z.array(z.string()),
  memberCount: z.number().int(),
  /** False when the partner does not offer this role to its clients: people who have it keep it. */
  offered: z.boolean(),
  /** The person holds everything this role allows, so they may change or delete it. */
  withinReach: z.boolean(),
  version: z.number().int(),
});
export type RoleCatalogueItem = z.infer<typeof roleCatalogueItem>;

export const roleCatalogue = z.object({
  roles: z.array(roleCatalogueItem),
  /** What the person may put into a role: nothing they do not hold themselves. */
  grantableKeys: z.array(z.string()),
  can: z.object({ create: z.boolean(), edit: z.boolean(), delete: z.boolean() }),
});
export type RoleCatalogue = z.infer<typeof roleCatalogue>;

export const partnerClientRoles = z.object({
  roles: z.array(
    z.object({
      id: z.string().uuid(),
      name: z.string(),
      description: z.string().nullable(),
      offered: z.boolean(),
      /** Someone in every company must be able to manage its users, so these roles are always offered. */
      alwaysOffered: z.boolean(),
    }),
  ),
  canEdit: z.boolean(),
});
export type PartnerClientRoles = z.infer<typeof partnerClientRoles>;
export const partnerClientRolesBody = z.object({ blockedRoleIds: z.array(z.string().uuid()).max(50) }).strict();
export type PartnerClientRolesBody = z.infer<typeof partnerClientRolesBody>;

/** Permission modules in the groups a person thinks in, for the role editor. Every module of the permission matrix is in one. */
export const PERMISSION_AREAS = [
  { key: 'trade', modules: ['masters', 'sales', 'purchase', 'expenses', 'inventory', 'crm', 'procurement', 'pos'] },
  { key: 'money', modules: ['banking', 'statement', 'loans', 'multicurrency'] },
  { key: 'books', modules: ['accounting', 'reports', 'budgets', 'fixedassets', 'imports', 'exports'] },
  { key: 'tax', modules: ['gst', 'tds', 'einvoice', 'ewaybill'] },
  { key: 'work', modules: ['tasks', 'portal', 'projects', 'manufacturing', 'payroll'] },
  { key: 'setup', modules: ['company', 'users', 'roles', 'settings', 'branding', 'plans', 'audit'] },
] as const;
export type PermissionAreaKey = (typeof PERMISSION_AREAS)[number]['key'];
export type PermissionModuleKey = (typeof PERMISSION_AREAS)[number]['modules'][number];
