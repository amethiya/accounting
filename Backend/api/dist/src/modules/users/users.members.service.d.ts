import type { AssignableRole, CaFirmMember, FieldIssue, Member, MemberListQuery, Paginated, ReactivateMemberBody, SetMemberRolesBody } from '@books/shared';
import type { PoolClient } from 'pg';
import * as repo from './users.members.repository.js';
import type { TenancyContext } from '../../common/context.js';
import type { ScopeRef } from '../rbac/rbac.service.js';
/**
 * Company users and firm staff (T-0702). One implementation serves both scopes:
 * the route layer resolves a `MemberScope` (company or CA firm) and everything
 * below works on that.
 *
 * Boundaries (HANDOFF §3.1, rule 12): assignments and roles are read and written
 * only through `rbacService` (which also runs T-0701's containment, clears the
 * permission cache after COMMIT, and writes `ROLE_ASSIGNED` / `ROLE_REVOKED`);
 * identity data comes from `authService`; the firm reach rule from tenancy's
 * public service. This module's own tables are the two membership tables.
 *
 * Membership is derived (Q-TEN-04 A / D2): a person is an active member of S
 * while they hold at least one assignment at exactly S. A membership row adds
 * the join date and, once deactivated, the role snapshot that reactivation
 * restores. Everything is held in memory per scope for list / search / sort;
 * a scope's user count is small (a company's staff, a firm's accountants).
 */
export interface Actor {
    userId?: string;
    ip?: string;
    requestId?: string;
}
export interface MemberScope {
    kind: repo.MembershipKind;
    id: string;
    ref: ScopeRef;
    /** The partner that owns custom roles usable here; null when the scope has none. */
    partnerId: string | null;
}
/**
 * D6: company member routes need the CLIENT side. The path id must equal the
 * admitted company, and the admitting assignment must be a company role or
 * platform: a firm or partner user admitted to this company never sees its users.
 */
export declare function resolveCompanyScope(tenancy: TenancyContext, companyId: string): MemberScope;
/** D7: firm routes reach what T-0601 allows (the firm itself, its partner, platform); containment re-checked against real assignments. */
export declare function resolveFirmScope(client: PoolClient, userId: string, tenancy: TenancyContext, firmId: string): Promise<MemberScope>;
/** `GET …/members`. */
export declare function listMembers(client: PoolClient, scope: MemberScope, actorUserId: string, query: MemberListQuery): Promise<Paginated<Member | CaFirmMember>>;
/** `GET …/members/:userId`. */
export declare function getMember(client: PoolClient, scope: MemberScope, actorUserId: string, userId: string): Promise<Member | CaFirmMember>;
/** `GET …/assignable-roles` (D10): flagged, never filtered, so the UI can say why an option is off. */
export declare function listAssignableRoles(client: PoolClient, scope: MemberScope, actorUserId: string): Promise<AssignableRole[]>;
/** Why a role cannot be assigned in this scope, or null. A role of another scope type or another partner's custom role is not assignable here. */
export declare function roleProblem(role: {
    scopeType: string;
    partnerId: string | null;
} | undefined, scope: MemberScope): FieldIssue | null;
export declare function rejectRoles(issues: Record<string, FieldIssue[]>): never;
export declare function auditEvent(scope: MemberScope, action: string, userId: string, summary: Record<string, unknown>): {
    entityType: string;
    entityId: string;
    summary: Record<string, unknown>;
    companyId?: string;
    action: string;
    scopeType: import("../../common/context.js").ScopeType;
    scopeId: string;
};
/** `PUT …/members/:userId/roles`: replaces the active set; additions first, so a swap between two administrator roles never trips the last-administrator guard. */
export declare function setMemberRoles(client: PoolClient, scope: MemberScope, actorUserId: string, userId: string, body: SetMemberRolesBody, actor: Actor): Promise<Member | CaFirmMember>;
/** `POST …/members/:userId/deactivate`: ends access at this scope only, remembers the roles (D3). */
export declare function deactivateMember(client: PoolClient, scope: MemberScope, actorUserId: string, userId: string, actor: Actor): Promise<Member | CaFirmMember>;
/**
 * `POST …/members/:userId/reactivate` (D4). Defaults to the snapshot taken at
 * deactivation; roles that no longer exist or no longer fit this scope are
 * skipped and reported. Every restored role is re-checked against the caller's
 * CURRENT authority, so reactivation can never escalate.
 */
export declare function reactivateMember(client: PoolClient, scope: MemberScope, actorUserId: string, userId: string, body: ReactivateMemberBody, actor: Actor): Promise<(Member | CaFirmMember) & {
    skippedRoleIds: string[];
}>;
