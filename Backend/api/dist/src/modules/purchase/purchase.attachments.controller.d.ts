import type { FastifyReply, FastifyRequest } from 'fastify';
/** `POST`: multipart, one file in field `file`; streamed straight into the service, never buffered here. */
export declare function upload(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function list(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/** D5: the stored file, never executed or rendered by the server: sniffed type, nosniff, sandboxed CSP, private no-store. */
export declare function content(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function remove(request: FastifyRequest, reply: FastifyReply): Promise<void>;
