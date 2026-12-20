import type { PlatformAnalyticsTrendsQuery } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
export declare function getOverview(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function getTrends(request: FastifyRequest<{
    Querystring: PlatformAnalyticsTrendsQuery;
}>, reply: FastifyReply): Promise<void>;
