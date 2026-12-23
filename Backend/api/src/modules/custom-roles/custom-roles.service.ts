import {
  CUSTOM_ROLES_MAX,
  type CreateCustomRoleBody,
  type CustomRoleBody,
  type PartnerClientRoles,
  type PartnerClientRolesBody,
  type RoleCatalogue,
  type UpdateCustomRoleBody,
} from '@books/shared';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';

import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import type { PermissionKey } from '../../db/seeds/permission-matrix.js';
import { recordOn } from '../audit/audit.service.js';
import * as rbacService from '../rbac/rbac.service.js';
import * as reviewService from '../review/review.service.js';
import * as invitationsService from '../users/users.invitations.service.js';
import type { MemberScope } from '../users/users.members.service.js';

/**
 * M48 - custom roles. A company or CA firm makes roles for its own people. Three rules hold everywhere:
 * nobody puts into a role, or takes over, a permission they do not hold themselves; the last person who can manage
 * users always keeps that; and a role that an approval rule or a waiting document needs keeps its approval right.
 * The permission checks themselves are rbac's (`grantableKeysAt`), shared with every other way of giving a role.
 */
export interface RolesCtx {
  client: PoolClient;
  actor: { userId: string; ip?: string; requestId?: string };
}

/** Only companies and CA firms make roles; `MemberScope` also describes partners. */
export type OwnerScope = MemberScope & { kind: 'company' | 'ca_firm' };

const OWNER_KEY = 'users.edit';
const refOf = (scope: OwnerScope) => ({ scopeType: scope.kind, scopeId: scope.id });

/** Opening a company at all needs this: without it the person signs in to a home page where nothing loads. */
const HOME_KEY = 'company.view';

/** Any action on a module needs its page, so `view` comes along whenever the person may give it. So does `HOME_KEY`. */
function withViewKeys(keys: readonly string[], grantable: ReadonlySet<string>): PermissionKey[] {
  const out = new Set(keys);
  for (const view of [HOME_KEY, ...keys.map((key) => `${key.split('.')[0]}.view`)]) if (grantable.has(view)) out.add(view);
  return [...out].sort() as PermissionKey[];
}

export async function getCatalogue(ctx: RolesCtx, scope: OwnerScope): Promise<RoleCatalogue> {
  const ref = refOf(scope);
  const rows = await rbacService.listRolesWithKeys(ctx.client, ref, scope.partnerId);
  const blocked = scope.kind === 'company' ? await rbacService.blockedRoleIds(ctx.client, scope.partnerId) : new Set<string>();
  const held = await rbacService.listAssignmentsAt(ctx.client, ref);
  const { authority, grantable } = await rbacService.grantableKeysAt(ctx.client, ctx.actor.userId, ref);
  const names = new Map(rows.map(({ role }) => [role.id, role.name]));
  return {
    roles: rows.map(({ role, permissionKeys }) => ({
      id: role.id,
      name: role.name,
      description: role.description,
      kind: role.ownerCompanyId || role.ownerCaFirmId ? 'own' : role.partnerId ? 'shared' : 'built_in',
      basedOnName: role.basedOnRoleId ? (names.get(role.basedOnRoleId) ?? null) : null,
      permissionKeys: [...permissionKeys].sort(),
      memberCount: new Set(held.filter((a) => a.roleId === role.id).map((a) => a.userId)).size,
      offered: !blocked.has(role.id),
      withinReach: permissionKeys.every((key) => grantable.has(key)),
      version: role.version,
    })),
    grantableKeys: [...grantable].sort(),
    can: { create: authority.has('roles.create'), edit: authority.has('roles.edit'), delete: authority.has('roles.delete') },
  };
}

/** A name must not repeat one people already see in the list, whoever made that role. */
async function assertNameFree(ctx: RolesCtx, scope: OwnerScope, name: string, exceptId: string | null): Promise<void> {
  const rows = await rbacService.listRolesWithKeys(ctx.client, refOf(scope), scope.partnerId);
  if (rows.some(({ role }) => role.id !== exceptId && role.name.toLowerCase() === name.toLowerCase())) throw new AppError('CUSTOM_ROLE_NAME_TAKEN');
  if (exceptId === null && rows.filter(({ role }) => role.ownerCompanyId || role.ownerCaFirmId).length >= CUSTOM_ROLES_MAX) {
    throw new AppError('CUSTOM_ROLE_LIMIT', { max: CUSTOM_ROLES_MAX });
  }
}

async function audit(ctx: RolesCtx, scope: OwnerScope, action: string, roleId: string, summary: Record<string, unknown>): Promise<void> {
  await recordOn(
    ctx.client,
    {
      action,
      scopeType: scope.kind,
      scopeId: scope.id,
      ...(scope.kind === 'company' ? { companyId: scope.id } : {}),
      entityType: 'role',
      entityId: roleId,
      summary,
    },
    ctx.actor,
  );
}

async function inputOf(ctx: RolesCtx, scope: OwnerScope, body: CustomRoleBody) {
  const { grantable } = await rbacService.grantableKeysAt(ctx.client, ctx.actor.userId, refOf(scope));
  return { name: body.name, description: body.description || null, permissionKeys: withViewKeys(body.permissionKeys, grantable) };
}

export async function createRole(ctx: RolesCtx, scope: OwnerScope, body: CreateCustomRoleBody): Promise<RoleCatalogue> {
  const input = await inputOf(ctx, scope, body);
  await assertNameFree(ctx, scope, input.name, null);
  // Only a role that can be seen here is remembered as the starting point.
  const known = await rbacService.listRolesWithKeys(ctx.client, refOf(scope), scope.partnerId);
  const basedOn = known.find(({ role }) => role.id === body.basedOnRoleId)?.role ?? null;
  const role = await rbacService.createOwnedRole(ctx.client, ctx.actor.userId, refOf(scope), {
    ...input,
    slug: `custom-${randomUUID()}`,
    basedOnRoleId: basedOn?.id ?? null,
  });
  if (!role) throw new AppError('CUSTOM_ROLE_NAME_TAKEN');
  await audit(ctx, scope, AUDIT_ACTIONS.CUSTOM_ROLE_CREATED, role.id, { name: input.name, basedOn: basedOn?.name ?? null, permissionKeys: input.permissionKeys });
  return getCatalogue(ctx, scope);
}

export async function updateRole(ctx: RolesCtx, scope: OwnerScope, roleId: string, { expectedVersion, ...body }: UpdateCustomRoleBody): Promise<RoleCatalogue> {
  const role = await rbacService.lockOwnedRole(ctx.client, refOf(scope), roleId);
  if (role.version !== expectedVersion) throw new AppError('CUSTOM_ROLE_VERSION_CONFLICT');
  const input = await inputOf(ctx, scope, body);
  await assertNameFree(ctx, scope, input.name, roleId);
  if (scope.kind === 'company') {
    const needing = await reviewService.approvalsNeedingRole(ctx.client, scope.id, roleId);
    const broken = needing.find((need) => need.modules.some((m) => !input.permissionKeys.includes(`${m}.approve` as PermissionKey)));
    if (broken) throw new AppError('CUSTOM_ROLE_NEEDED_BY_RULE', { rule: broken.ruleName });
  }
  if (!(await rbacService.updateOwnedRole(ctx.client, ctx.actor.userId, role, input))) throw new AppError('CUSTOM_ROLE_NAME_TAKEN');
  await audit(ctx, scope, AUDIT_ACTIONS.CUSTOM_ROLE_UPDATED, roleId, {
    name: input.name,
    previousName: role.name,
    added: input.permissionKeys.filter((key) => !role.permissions.includes(key)),
    removed: role.permissions.filter((key) => !input.permissionKeys.includes(key)),
  });
  return getCatalogue(ctx, scope);
}

/** Only a role nobody has, is invited to, or needs for an approval can go. The audit log keeps what it allowed. */
export async function deleteRole(ctx: RolesCtx, scope: OwnerScope, roleId: string): Promise<RoleCatalogue> {
  const role = await rbacService.lockOwnedRole(ctx.client, refOf(scope), roleId);
  const holders = (await rbacService.listAssignmentsAt(ctx.client, refOf(scope))).filter((a) => a.roleId === roleId).length;
  if (holders > 0) throw new AppError('CUSTOM_ROLE_IN_USE', { count: holders });
  if (await invitationsService.hasPendingInvitationWithRole(ctx.client, scope, roleId)) throw new AppError('CUSTOM_ROLE_INVITED');
  if (scope.kind === 'company') {
    const [need] = await reviewService.approvalsNeedingRole(ctx.client, scope.id, roleId);
    if (need) throw new AppError('CUSTOM_ROLE_NEEDED_BY_RULE', { rule: need.ruleName });
  }
  await rbacService.deleteOwnedRole(ctx.client, ctx.actor.userId, role);
  await audit(ctx, scope, AUDIT_ACTIONS.CUSTOM_ROLE_DELETED, roleId, { name: role.name, permissionKeys: role.permissions });
  return getCatalogue(ctx, scope);
}

// ------------------------------------------------ what a partner offers its clients

async function builtInCompanyRoles(client: PoolClient) {
  return (await rbacService.listRolesWithKeys(client, { scopeType: 'company', scopeId: null }, null)).filter(({ role }) => role.isSystem);
}

export async function getClientRoles(ctx: RolesCtx, partnerId: string): Promise<PartnerClientRoles> {
  const blocked = await rbacService.blockedRoleIds(ctx.client, partnerId);
  const { authority } = await rbacService.grantableKeysAt(ctx.client, ctx.actor.userId, { scopeType: 'partner', scopeId: partnerId });
  return {
    roles: (await builtInCompanyRoles(ctx.client)).map(({ role, permissionKeys }) => ({
      id: role.id,
      name: role.name,
      description: role.description,
      offered: !blocked.has(role.id),
      alwaysOffered: permissionKeys.includes(OWNER_KEY),
    })),
    canEdit: authority.has('roles.edit'),
  };
}

/** Stops new uses of a role in the partner's client companies. Nobody who already has one loses it. */
export async function setClientRoles(ctx: RolesCtx, partnerId: string, body: PartnerClientRolesBody): Promise<PartnerClientRoles> {
  const roles = await builtInCompanyRoles(ctx.client);
  const wanted = [...new Set(body.blockedRoleIds)].map((id) => {
    const found = roles.find(({ role }) => role.id === id);
    if (!found) throw new AppError('RBAC_ROLE_NOT_FOUND');
    if (found.permissionKeys.includes(OWNER_KEY)) throw new AppError('CLIENT_ROLE_ALWAYS_OFFERED', { role: found.role.name });
    return found.role;
  });
  await rbacService.setBlockedRoles(ctx.client, ctx.actor.userId, partnerId, wanted.map((role) => role.id));
  await recordOn(
    ctx.client,
    {
      action: AUDIT_ACTIONS.PARTNER_CLIENT_ROLES_CHANGED,
      scopeType: 'partner',
      scopeId: partnerId,
      entityType: 'partner',
      entityId: partnerId,
      summary: { notOffered: wanted.map((role) => role.name) },
    },
    ctx.actor,
  );
  return getClientRoles(ctx, partnerId);
}
