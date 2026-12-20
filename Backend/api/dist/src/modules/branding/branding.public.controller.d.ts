import type { BrandAssetKind } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
export declare function getBrand(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function assetHandler(kind: BrandAssetKind): (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
