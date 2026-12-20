import type { FastifyReply, FastifyRequest } from 'fastify';
import type { GstCtx } from './gst.types.js';
/**
 * HTTP translation only (HANDOFF §3.1). The company always comes from the request's session, never from the client; a
 * caller with no company gets a typed 403 before any body is parsed.
 */
export declare function gstCtx(request: FastifyRequest): GstCtx;
export declare function companyGuard(request: FastifyRequest): Promise<void>;
export declare function getSettings(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function putSettings(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function getRateClassifications(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function putRateClassifications(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function getUnitMappings(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function putUnitMappings(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function getUqcCodes(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function getRules(request: FastifyRequest, reply: FastifyReply): Promise<void>;
