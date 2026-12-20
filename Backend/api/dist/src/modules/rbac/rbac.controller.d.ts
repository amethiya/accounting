import type { FastifyReply, FastifyRequest } from 'fastify';
import type { AssignmentParams, AssignRoleBody, EffectivePermissionsQuery, RoleParams, UpdateRolePermissionsBody, UserParams } from './rbac.schema.js';
export declare function listPermissions(_request: FastifyRequest, reply: FastifyReply): Promise<never>;
export declare function listRoles(_request: FastifyRequest, reply: FastifyReply): Promise<never>;
export declare function getRole(request: FastifyRequest<{
    Params: RoleParams;
}>, reply: FastifyReply): Promise<never>;
export declare function updateRolePermissions(request: FastifyRequest<{
    Params: RoleParams;
    Body: UpdateRolePermissionsBody;
}>, reply: FastifyReply): Promise<never>;
export declare function assignRole(request: FastifyRequest<{
    Params: UserParams;
    Body: AssignRoleBody;
}>, reply: FastifyReply): Promise<never>;
export declare function revokeAssignment(request: FastifyRequest<{
    Params: AssignmentParams;
}>, reply: FastifyReply): Promise<never>;
export declare function getEffectivePermissions(request: FastifyRequest<{
    Params: UserParams;
    Querystring: EffectivePermissionsQuery;
}>, reply: FastifyReply): Promise<never>;
/**
 * `GET /me/permissions` (T-0601): the exact set the rbac plugin would use for
 * this request — the admitting assignment's set for a company request, the
 * acting scope's otherwise (D4). `scope` is null for a request with no
 * resolved scope (several assignments, nothing selected): then `permissions`
 * is empty.
 */
export declare function getMyPermissions(request: FastifyRequest, reply: FastifyReply): Promise<never>;
