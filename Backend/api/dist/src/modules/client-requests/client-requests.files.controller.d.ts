import type { FastifyReply, FastifyRequest } from 'fastify';
/**
 * `POST`: multipart. Text fields (`body`, `visibility`) first, then 1-5 parts named `file`. Each file is streamed
 * straight to storage as it arrives, never buffered here. If anything fails, every file already stored is removed.
 */
export declare function upload(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function list(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/** D6: the stored file, never rendered by the server: attachment by default, nosniff, sandboxed CSP, private no-store. */
export declare function content(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function remove(request: FastifyRequest, reply: FastifyReply): Promise<void>;
