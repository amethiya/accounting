import type { MemberListQuery, ReactivateMemberBody, SetMemberRolesBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
type CompanyParams = {
    id: string;
};
type CompanyUserParams = {
    id: string;
    userId: string;
};
type FirmParams = {
    firmId: string;
};
type FirmUserParams = {
    firmId: string;
    userId: string;
};
/** A route family is a company or a CA firm; the handlers below are otherwise identical. */
type ScopeParams = CompanyParams | FirmParams;
export declare function listMembers(request: FastifyRequest<{
    Params: ScopeParams;
    Querystring: MemberListQuery;
}>, reply: FastifyReply): Promise<never>;
export declare function getMember(request: FastifyRequest<{
    Params: CompanyUserParams | FirmUserParams;
}>, reply: FastifyReply): Promise<never>;
export declare function listAssignableRoles(request: FastifyRequest<{
    Params: ScopeParams;
}>, reply: FastifyReply): Promise<never>;
export declare function setMemberRoles(request: FastifyRequest<{
    Params: CompanyUserParams | FirmUserParams;
    Body: SetMemberRolesBody;
}>, reply: FastifyReply): Promise<never>;
export declare function deactivateMember(request: FastifyRequest<{
    Params: CompanyUserParams | FirmUserParams;
}>, reply: FastifyReply): Promise<never>;
export declare function reactivateMember(request: FastifyRequest<{
    Params: CompanyUserParams | FirmUserParams;
    Body: ReactivateMemberBody;
}>, reply: FastifyReply): Promise<never>;
export {};
