import type { FastifyReply, FastifyRequest } from 'fastify';
/** `POST`: multipart, one file in field `file`, streamed straight to storage (never buffered). `gst.create`. */
export declare function upload(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function list(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function get(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function listRows(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function discard(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function retry(request: FastifyRequest, reply: FastifyReply): Promise<void>;
