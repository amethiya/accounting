import * as repo from './users.members.repository.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { recordOn } from '../audit/audit.service.js';
import * as authService from '../auth/auth.service.js';
import * as rbacService from '../rbac/rbac.service.js';
import { resolveFirmReach } from '../tenancy/tenancy.engagements.service.js';
import { parseSort, toPaginated } from '../tenancy/tenancy.service.js';
/** The users.edit key that both gates these mutations and marks a scope's administrator (T-0701 D5). */
const MANAGING_KEY = 'users.edit';
const FIRM_WIDE_KEY = 'company.create';
const MEMBER_SORT = { fullName: 'fullName', joinedAt: 'joinedAt' };
// ----------------------------------------------------------------- scopes
/**
 * D6: company member routes need the CLIENT side. The path id must equal the
 * admitted company, and the admitting assignment must be a company role or
 * platform: a firm or partner user admitted to this company never sees its users.
 */
export function resolveCompanyScope(tenancy, companyId) {
    if (tenancy.companyId !== companyId)
        throw new AppError('TENANCY_PATH_COMPANY_MISMATCH');
    const via = tenancy.via;
    if (!via || (via.scopeType !== 'company' && via.scopeType !== 'platform')) {
        throw new AppError('USERS_MANAGED_BY_CLIENT');
    }
    return { kind: 'company', id: companyId, ref: { scopeType: 'company', scopeId: companyId }, partnerId: tenancy.partnerId };
}
/** D7: firm routes reach what T-0601 allows (the firm itself, its partner, platform); containment re-checked against real assignments. */
export async function resolveFirmScope(client, userId, tenancy, firmId) {
    const firm = await resolveFirmReach(client, userId, tenancy, firmId);
    return { kind: 'ca_firm', id: firm.id, ref: { scopeType: 'ca_firm', scopeId: firm.id }, partnerId: firm.partnerId };
}
async function loadMembers(client, scope, actorUserId, onlyUserId) {
    const assignments = await rbacService.listAssignmentsAt(client, scope.ref, onlyUserId);
    const memberships = await repo.listMemberships(client, scope.kind, scope.id, onlyUserId);
    const heldBy = new Map();
    for (const assignment of assignments) {
        const list = heldBy.get(assignment.userId) ?? [];
        list.push(assignment);
        heldBy.set(assignment.userId, list);
    }
    const rowOf = new Map(memberships.map((row) => [row.userId, row]));
    // Members: anyone holding an assignment here, plus anyone whose membership was deactivated.
    const memberIds = new Set(heldBy.keys());
    for (const row of memberships)
        if (row.status === 'deactivated')
            memberIds.add(row.userId);
    const previousIds = new Set();
    const personIds = new Set(memberIds);
    for (const userId of memberIds) {
        const row = rowOf.get(userId);
        if (!heldBy.has(userId) && row) {
            row.previousRoleIds.forEach((id) => previousIds.add(id));
            if (row.deactivatedBy)
                personIds.add(row.deactivatedBy);
        }
    }
    const people = new Map((await authService.getUserBasics([...personIds])).map((person) => [person.id, person]));
    const previousRoles = new Map((await rbacService.getRolesByIds(client, [...previousIds])).map((role) => [role.id, role]));
    const views = [];
    for (const userId of memberIds) {
        const person = people.get(userId);
        if (!person)
            continue;
        const held = heldBy.get(userId) ?? [];
        const row = rowOf.get(userId);
        const active = held.length > 0;
        const joinedAt = row?.createdAt ?? held.map((a) => a.createdAt).sort((a, b) => a.getTime() - b.getTime())[0] ?? new Date(0);
        const deactivator = !active && row?.deactivatedBy ? people.get(row.deactivatedBy) : undefined;
        const view = {
            userId,
            fullName: person.fullName,
            email: person.email,
            phone: person.phone,
            accountStatus: person.status,
            memberStatus: active ? 'active' : 'deactivated',
            roles: held.map((a) => ({ assignmentId: a.assignmentId, roleId: a.roleId, slug: a.slug, name: a.name })),
            previousRoles: active
                ? []
                : (row?.previousRoleIds ?? []).flatMap((id) => {
                    const role = previousRoles.get(id);
                    return role ? [{ roleId: role.id, slug: role.slug, name: role.name }] : [];
                }),
            joinedAt: joinedAt.toISOString(),
            deactivatedAt: !active && row?.deactivatedAt ? row.deactivatedAt.toISOString() : null,
            deactivatedBy: deactivator ? { userId: deactivator.id, fullName: deactivator.fullName } : null,
            isSelf: userId === actorUserId,
        };
        if (scope.kind === 'ca_firm')
            view.firmWide = held.some((a) => a.permissionKeys.includes(FIRM_WIDE_KEY));
        views.push(view);
    }
    return views;
}
/** `GET …/members`. */
export async function listMembers(client, scope, actorUserId, query) {
    const sort = parseSort(query.sort, MEMBER_SORT, 'fullName');
    const needle = query.search?.toLowerCase();
    const filtered = (await loadMembers(client, scope, actorUserId)).filter((view) => (query.status === 'all' || view.memberStatus === query.status) &&
        (!needle || view.fullName.toLowerCase().includes(needle) || view.email.toLowerCase().includes(needle)));
    const direction = sort.dir === 'asc' ? 1 : -1;
    filtered.sort((a, b) => {
        const left = sort.column === 'joinedAt' ? a.joinedAt : a.fullName.toLowerCase();
        const right = sort.column === 'joinedAt' ? b.joinedAt : b.fullName.toLowerCase();
        if (left !== right)
            return (left < right ? -1 : 1) * direction;
        return a.userId < b.userId ? -1 : 1;
    });
    const start = (query.page - 1) * query.pageSize;
    return toPaginated(filtered.slice(start, start + query.pageSize), filtered.length, query.page, query.pageSize);
}
async function mustLoadMember(client, scope, actorUserId, userId) {
    const [view] = await loadMembers(client, scope, actorUserId, userId);
    if (!view)
        throw new AppError('USERS_MEMBER_NOT_FOUND');
    return view;
}
/** `GET …/members/:userId`. */
export async function getMember(client, scope, actorUserId, userId) {
    return mustLoadMember(client, scope, actorUserId, userId);
}
/** `GET …/assignable-roles` (D10): flagged, never filtered, so the UI can say why an option is off. */
export async function listAssignableRoles(client, scope, actorUserId) {
    const rows = await rbacService.listAssignableRolesAt(client, actorUserId, scope.ref, scope.partnerId);
    return rows.map(({ role, assignable }) => ({
        roleId: role.id,
        slug: role.slug,
        name: role.name,
        description: role.description,
        isSystem: role.isSystem,
        assignable,
        ...(assignable ? {} : { reason: 'EXCEEDS_GRANTOR' }),
    }));
}
/**
 * D5: a mutation only ever touches someone who is already a member (active or
 * deactivated) of this scope, otherwise 404 and nothing written. Locks the
 * person's assignment rows, then their membership row, before any check reads.
 */
async function lockTarget(client, scope, userId) {
    const assignments = await rbacService.lockMemberAssignments(client, userId, scope.ref);
    const membership = await repo.lockMembership(client, scope.kind, scope.id, userId);
    if (assignments.length === 0 && membership?.status !== 'deactivated')
        throw new AppError('USERS_MEMBER_NOT_FOUND');
    return { assignments, membership };
}
/** Why a role cannot be assigned in this scope, or null. A role of another scope type or another partner's custom role is not assignable here. */
export function roleProblem(role, scope) {
    if (!role)
        return { code: 'NOT_FOUND' };
    if (role.scopeType !== scope.ref.scopeType)
        return { code: 'NOT_ALLOWED' };
    if (role.partnerId !== null && role.partnerId !== scope.partnerId)
        return { code: 'NOT_ALLOWED' };
    return null;
}
export function rejectRoles(issues) {
    throw new AppError('USERS_ROLE_NOT_ASSIGNABLE', undefined, { fieldIssues: issues });
}
export function auditEvent(scope, action, userId, summary) {
    return {
        action,
        scopeType: scope.ref.scopeType,
        scopeId: scope.id,
        ...(scope.kind === 'company' ? { companyId: scope.id } : {}),
        entityType: 'user',
        entityId: userId,
        summary,
    };
}
/** `PUT …/members/:userId/roles`: replaces the active set; additions first, so a swap between two administrator roles never trips the last-administrator guard. */
export async function setMemberRoles(client, scope, actorUserId, userId, body, actor) {
    const { assignments } = await lockTarget(client, scope, userId);
    if (assignments.length === 0)
        throw new AppError('USERS_MEMBER_ALREADY_DEACTIVATED');
    const found = new Map((await rbacService.getRolesByIds(client, body.roleIds)).map((role) => [role.id, role]));
    const issues = {};
    body.roleIds.forEach((roleId, index) => {
        const problem = roleProblem(found.get(roleId), scope);
        if (problem)
            issues[`roleIds.${index}`] = [problem];
    });
    if (Object.keys(issues).length > 0)
        rejectRoles(issues);
    const held = new Set(assignments.map((a) => a.roleId));
    const wanted = new Set(body.roleIds);
    for (const roleId of body.roleIds) {
        if (held.has(roleId))
            continue;
        await rbacService.assignRole(client, userId, { roleId, scopeType: scope.ref.scopeType, scopeId: scope.ref.scopeId }, actor, MANAGING_KEY);
    }
    for (const assignment of assignments) {
        if (wanted.has(assignment.roleId))
            continue;
        await rbacService.revokeAssignment(client, userId, assignment.assignmentId, actor, MANAGING_KEY);
    }
    return mustLoadMember(client, scope, actorUserId, userId);
}
/** `POST …/members/:userId/deactivate`: ends access at this scope only, remembers the roles (D3). */
export async function deactivateMember(client, scope, actorUserId, userId, actor) {
    const { assignments } = await lockTarget(client, scope, userId);
    if (userId === actorUserId)
        throw new AppError('USERS_CANNOT_DEACTIVATE_SELF');
    if (assignments.length === 0)
        throw new AppError('USERS_MEMBER_ALREADY_DEACTIVATED');
    for (const assignment of assignments) {
        await rbacService.revokeAssignment(client, userId, assignment.assignmentId, actor, MANAGING_KEY);
    }
    const previousRoleIds = [...new Set(assignments.map((a) => a.roleId))];
    await repo.markDeactivated(client, scope.kind, scope.id, userId, actorUserId, previousRoleIds);
    await recordOn(client, auditEvent(scope, AUDIT_ACTIONS.MEMBER_DEACTIVATED, userId, {
        userId,
        previousRoleSlugs: [...new Set(assignments.map((a) => a.slug))],
    }), actor);
    return mustLoadMember(client, scope, actorUserId, userId);
}
/**
 * `POST …/members/:userId/reactivate` (D4). Defaults to the snapshot taken at
 * deactivation; roles that no longer exist or no longer fit this scope are
 * skipped and reported. Every restored role is re-checked against the caller's
 * CURRENT authority, so reactivation can never escalate.
 */
export async function reactivateMember(client, scope, actorUserId, userId, body, actor) {
    const { assignments, membership } = await lockTarget(client, scope, userId);
    if (assignments.length > 0 || membership?.status !== 'deactivated')
        throw new AppError('USERS_MEMBER_NOT_DEACTIVATED');
    const explicit = body.roleIds !== undefined;
    const requested = body.roleIds ?? membership.previousRoleIds;
    const found = new Map((await rbacService.getRolesByIds(client, requested)).map((role) => [role.id, role]));
    const restore = [];
    const skipped = [];
    const issues = {};
    requested.forEach((roleId, index) => {
        const problem = roleProblem(found.get(roleId), scope);
        if (!problem)
            restore.push(roleId);
        else if (explicit)
            issues[`roleIds.${index}`] = [problem];
        else
            skipped.push(roleId);
    });
    if (Object.keys(issues).length > 0)
        rejectRoles(issues);
    // Nothing left to restore would leave a member with no role, which is no membership at all.
    if (restore.length === 0)
        rejectRoles({ roleIds: [{ code: 'NOT_FOUND' }] });
    for (const roleId of restore) {
        await rbacService.assignRole(client, userId, { roleId, scopeType: scope.ref.scopeType, scopeId: scope.ref.scopeId }, actor, MANAGING_KEY);
    }
    await repo.markActive(client, scope.kind, scope.id, userId);
    await recordOn(client, auditEvent(scope, AUDIT_ACTIONS.MEMBER_REACTIVATED, userId, {
        userId,
        previousRoleSlugs: [...found.values()].map((role) => role.slug),
        restoredRoleSlugs: restore.flatMap((id) => (found.get(id) ? [found.get(id).slug] : [])),
        skippedRoleIds: skipped,
    }), actor);
    const view = await mustLoadMember(client, scope, actorUserId, userId);
    return { ...view, skippedRoleIds: skipped };
}
//# sourceMappingURL=users.members.service.js.map