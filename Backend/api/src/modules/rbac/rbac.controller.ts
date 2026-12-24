import type { FastifyReply, FastifyRequest } from 'fastify';

import type {
  AssignmentParams,
  AssignRoleBody,
  EffectivePermissionsQuery,
  RoleParams,
  UpdateRolePermissionsBody,
  UserParams,
} from './rbac.schema.js';
import * as rbacService from './rbac.service.js';
import { permissionScopeOf } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import { assertCanAddUser } from '../subscriptions/subscriptions.entitlements.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/** Translates HTTP ↔ service (HANDOFF §3.1) — no business logic here. */

function actorFrom(request: FastifyRequest): rbacService.Actor {
  // `Actor.userId` is plain-optional (no explicit `| undefined`), so under
  // `exactOptionalPropertyTypes` the key must be omitted rather than set to
  // `undefined` when there is no authenticated actor.
  return {
    ...(request.auth?.userId !== undefined ? { userId: request.auth.userId } : {}),
    ip: request.ip,
    requestId: request.id,
  };
}

export async function listPermissions(_request: FastifyRequest, reply: FastifyReply) {
  const rows = await rbacService.listPermissions();
  return reply.status(HTTP_STATUS.OK).send(rows);
}

function viewerFrom(request: FastifyRequest): rbacService.RoleViewer {
  if (!request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  return request.tenancy;
}

export async function listRoles(request: FastifyRequest, reply: FastifyReply) {
  const rows = await rbacService.listRoles(viewerFrom(request));
  return reply.status(HTTP_STATUS.OK).send(rows);
}

export async function getRole(request: FastifyRequest<{ Params: RoleParams }>, reply: FastifyReply) {
  const role = await rbacService.getRoleWithPermissions(request.params.roleId, viewerFrom(request));
  return reply.status(HTTP_STATUS.OK).send(role);
}

export async function updateRolePermissions(
  request: FastifyRequest<{ Params: RoleParams; Body: UpdateRolePermissionsBody }>,
  reply: FastifyReply,
) {
  if (!request.pg) {
    throw new AppError('TENANCY_SCOPE_REQUIRED');
  }
  const role = await rbacService.updateRolePermissions(request.pg, request.params.roleId, request.body.permissionKeys, actorFrom(request));
  return reply.status(HTTP_STATUS.OK).send(role);
}

export async function assignRole(request: FastifyRequest<{ Params: UserParams; Body: AssignRoleBody }>, reply: FastifyReply) {
  if (!request.pg) {
    throw new AppError('TENANCY_SCOPE_REQUIRED');
  }
  const { roleId, scopeType, scopeId = null } = request.body;
  const pg = request.pg;
  // This route can bring someone new into a company or firm, so it counts against the plan like an invitation does.
  const checkPlan = async (): Promise<void> => {
    if (scopeType === 'company' && scopeId) {
      const blocked = await rbacService.blockedRoleIds(pg, await tenancyService.getCompanyPartnerId(pg, scopeId));
      if (blocked.has(roleId)) throw new AppError('USERS_ROLE_NOT_ASSIGNABLE');
    }
    if ((scopeType !== 'company' && scopeType !== 'ca_firm') || !scopeId) return;
    const held = await rbacService.listAssignmentsAt(pg, { scopeType, scopeId }, request.params.userId);
    if (held.length === 0) await assertCanAddUser(pg, { kind: scopeType, id: scopeId });
  };
  const assignment = await rbacService.assignRole(pg, request.params.userId, { roleId, scopeType, scopeId }, actorFrom(request), undefined, checkPlan);
  return reply.status(HTTP_STATUS.CREATED).send(assignment);
}

export async function revokeAssignment(request: FastifyRequest<{ Params: AssignmentParams }>, reply: FastifyReply) {
  if (!request.pg) {
    throw new AppError('TENANCY_SCOPE_REQUIRED');
  }
  await rbacService.revokeAssignment(request.pg, request.params.userId, request.params.assignmentId, actorFrom(request));
  return reply.status(HTTP_STATUS.NO_CONTENT).send();
}

export async function getEffectivePermissions(
  request: FastifyRequest<{ Params: UserParams; Querystring: EffectivePermissionsQuery }>,
  reply: FastifyReply,
) {
  // rbac.plugin.ts already guarantees request.auth for a route declaring
  // `requiredPermission` (which this one does) — defensive check only.
  if (!request.auth) {
    throw new AppError('AUTH_REQUIRED');
  }
  const scopeId = request.query.scopeId ?? null;
  const permissions = await rbacService.getEffectivePermissionsForCaller(
    request.auth.userId,
    request.params.userId,
    request.query.scopeType,
    scopeId,
  );
  return reply.status(HTTP_STATUS.OK).send({
    userId: request.params.userId,
    scopeType: request.query.scopeType,
    scopeId,
    permissions,
  });
}

/**
 * `GET /me/permissions` (T-0601): the exact set the rbac plugin would use for
 * this request — the admitting assignment's set for a company request, the
 * acting scope's otherwise (D4). `scope` is null for a request with no
 * resolved scope (several assignments, nothing selected): then `permissions`
 * is empty.
 */
export async function getMyPermissions(request: FastifyRequest, reply: FastifyReply) {
  if (!request.auth || !request.tenancy || !request.pg) {
    throw new AppError('TENANCY_SCOPE_REQUIRED');
  }
  const tenancy = request.tenancy;
  const unresolved = tenancy.scopeType === 'company' && tenancy.companyId === null;
  if (unresolved) {
    return reply.status(HTTP_STATUS.OK).send({ scope: null, companyId: null, via: null, permissions: [] });
  }
  const scope = permissionScopeOf(tenancy);
  const permissions = await rbacService.getRequestPermissions(request.auth.userId, tenancy);
  const via = tenancy.via
    ? { ...tenancy.via, name: await tenancyService.scopeDisplayName(request.pg, request.auth.userId, tenancy, tenancy.via) }
    : null;
  return reply.status(HTTP_STATUS.OK).send({ scope, companyId: tenancy.companyId, via, permissions, supportAccess: tenancy.supportAccess ? { expiresAt: tenancy.supportAccess.expiresAt } : null });
}
