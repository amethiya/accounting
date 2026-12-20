import type { AcceptInvitationBody, LookupInvitationResponse } from '@books/shared';
import * as authService from '../auth/auth.service.js';
/**
 * The two PUBLIC invitation calls, lookup and accept, plus the mail worker's
 * deliverability check (T-0703 D6). They have no `request.pg`, so each runs in
 * its own transaction under a temporary PLATFORM session, solely to find the
 * invitation by its token hash. Before anything is granted, accept narrows the
 * session to the invited company or firm, so the writes are checked by that
 * tenant's own RLS. This is the one audited place where a public call touches
 * `user_invitations`.
 *
 * Failure shape: an unknown, malformed, expired, revoked or used token is ONE
 * reason (`USERS_INVITATION_INVALID`), so the response is no oracle for which.
 * The token and its hash are never logged or audited.
 */
export interface PublicMeta {
    userAgent: string | null;
    ipAddress: string | null;
    requestId: string;
}
export declare function lookupInvitation(token: string): Promise<LookupInvitationResponse>;
export declare function acceptInvitation(body: AcceptInvitationBody, meta: PublicMeta): Promise<authService.LoginResult>;
/** The mail worker's check (D8): send only if the invitation is still pending, unexpired, and holds exactly the hash the job was rendered for. */
export declare function shouldDeliverInvitation(invitationId: string, tokenHash: string): Promise<boolean>;
