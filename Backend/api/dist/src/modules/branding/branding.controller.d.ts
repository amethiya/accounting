import type { BrandAssetKind } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
export declare function list(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function get(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function validate(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function create(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function update(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function assign(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function archive(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function restore(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/** Multipart, one file in field `file`; streamed straight to storage, never buffered. */
export declare function uploadHandler(kind: BrandAssetKind): (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
export declare function removeAssetHandler(kind: BrandAssetKind): (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
