import type { AcceptInvitationBody, CreateInvitationBody, InvitationListQuery, LookupInvitationBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
type ScopeParams = {
    id: string;
} | {
    firmId: string;
};
type InvitationParams = ({
    id: string;
} | {
    firmId: string;
}) & {
    invitationId: string;
};
export declare function createInvitation(request: FastifyRequest<{
    Params: ScopeParams;
    Body: CreateInvitationBody;
}>, reply: FastifyReply): Promise<never>;
export declare function listInvitations(request: FastifyRequest<{
    Params: ScopeParams;
    Querystring: InvitationListQuery;
}>, reply: FastifyReply): Promise<never>;
export declare function resendInvitation(request: FastifyRequest<{
    Params: InvitationParams;
}>, reply: FastifyReply): Promise<never>;
export declare function revokeInvitation(request: FastifyRequest<{
    Params: InvitationParams;
}>, reply: FastifyReply): Promise<never>;
export declare function lookupInvitation(request: FastifyRequest<{
    Body: LookupInvitationBody;
}>, reply: FastifyReply): Promise<never>;
export declare function acceptInvitation(request: FastifyRequest<{
    Body: AcceptInvitationBody;
}>, reply: FastifyReply): Promise<never>;
export {};
