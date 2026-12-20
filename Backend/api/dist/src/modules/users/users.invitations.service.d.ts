import type { CreateInvitationBody, Invitation, InvitationListQuery, Paginated } from '@books/shared';
import type { PoolClient } from 'pg';
import { type Actor, type MemberScope } from './users.members.service.js';
/** `POST …/invitations`. */
export declare function createInvitation(client: PoolClient, scope: MemberScope, actorUserId: string, body: CreateInvitationBody, actor: Actor): Promise<Invitation>;
/** `GET …/invitations`. */
export declare function listInvitations(client: PoolClient, scope: MemberScope, query: InvitationListQuery): Promise<Paginated<Invitation>>;
/** `POST …/invitations/:invitationId/resend`: rotates the token (the old link dies) and restarts the lifetime. */
export declare function resendInvitation(client: PoolClient, scope: MemberScope, actorUserId: string, invitationId: string, actor: Actor): Promise<Invitation>;
/** `POST …/invitations/:invitationId/revoke`. */
export declare function revokeInvitation(client: PoolClient, scope: MemberScope, actorUserId: string, invitationId: string, actor: Actor): Promise<Invitation>;
