import type { AccessListQuery, CreateClientBody, EngagementListQuery, LinkClientBody, SetStaffBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
type FirmParams = {
    firmId: string;
};
type EngagementParams = {
    firmId: string;
    engagementId: string;
};
type AccessParams = {
    id: string;
    engagementId: string;
};
export declare function listFirmClients(request: FastifyRequest<{
    Params: FirmParams;
    Querystring: EngagementListQuery;
}>, reply: FastifyReply): Promise<never>;
export declare function createClient(request: FastifyRequest<{
    Params: FirmParams;
    Body: CreateClientBody;
}>, reply: FastifyReply): Promise<never>;
export declare function linkClient(request: FastifyRequest<{
    Params: FirmParams;
    Body: LinkClientBody;
}>, reply: FastifyReply): Promise<never>;
export declare function endEngagement(request: FastifyRequest<{
    Params: EngagementParams;
}>, reply: FastifyReply): Promise<never>;
export declare function setEngagementStaff(request: FastifyRequest<{
    Params: EngagementParams;
    Body: SetStaffBody;
}>, reply: FastifyReply): Promise<never>;
export declare function listAccess(request: FastifyRequest<{
    Params: {
        id: string;
    };
    Querystring: AccessListQuery;
}>, reply: FastifyReply): Promise<never>;
export declare function revokeAccess(request: FastifyRequest<{
    Params: AccessParams;
}>, reply: FastifyReply): Promise<never>;
export declare function restoreAccess(request: FastifyRequest<{
    Params: AccessParams;
}>, reply: FastifyReply): Promise<never>;
export {};
