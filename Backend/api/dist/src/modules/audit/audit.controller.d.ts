import type { AuditExportRequest, AuditFacetsQuery, AuditListQuery } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
export declare function listAuditHandler(request: FastifyRequest<{
    Querystring: AuditListQuery;
}>, _reply: FastifyReply): Promise<{
    page: number;
    pageSize: number;
    data: {
        id: string;
        actor: {
            email: string | null;
            id: string;
            name: string | null;
        } | null;
        companyId: string | null;
        summary: Record<string, unknown> | null;
        companyName: string | null;
        entityType: string | null;
        action: string;
        scopeType: string;
        scopeId: string | null;
        actorUserId: string | null;
        entityId: string | null;
        requestId: string | null;
        occurredAt: string;
        actorIp: string | null;
        detailsHidden: boolean;
        hasDiff: boolean;
    }[];
    total: number;
    totalPages: number;
}>;
export declare function auditFacetsHandler(request: FastifyRequest<{
    Querystring: AuditFacetsQuery;
}>, _reply: FastifyReply): Promise<{
    actions: string[];
    entityTypes: string[];
    actors: {
        email: string | null;
        id: string;
        name: string | null;
    }[];
    scopeTypes?: string[] | undefined;
}>;
export declare function auditDetailHandler(request: FastifyRequest<{
    Params: {
        id: string;
    };
}>, _reply: FastifyReply): Promise<{
    entry: {
        id: string;
        actor: {
            email: string | null;
            id: string;
            name: string | null;
        } | null;
        companyId: string | null;
        summary: Record<string, unknown> | null;
        companyName: string | null;
        entityType: string | null;
        action: string;
        scopeType: string;
        scopeId: string | null;
        actorUserId: string | null;
        entityId: string | null;
        requestId: string | null;
        occurredAt: string;
        actorIp: string | null;
        detailsHidden: boolean;
        hasDiff: boolean;
    };
    diff: {
        from: string | null;
        to: string | null;
        field: string;
        change: "value" | "removed" | "added" | "changed";
        valuesWithheld: boolean;
    }[];
    sameRequestCount: number;
}>;
export declare function exportAuditHandler(request: FastifyRequest<{
    Body: AuditExportRequest;
}>, reply: FastifyReply): Promise<never>;
