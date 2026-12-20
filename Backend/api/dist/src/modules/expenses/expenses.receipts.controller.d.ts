import type { FastifyReply, FastifyRequest } from 'fastify';
/**
 * `POST`: multipart, one file in field `file`, optional field `expenseId` which must come BEFORE the file
 * (the file is streamed straight to storage, never buffered). `expenses.create`; with `expenseId` also `expenses.edit`.
 */
export declare function upload(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function list(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function get(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/** D9: the stored file, never executed or rendered by the server: stored (sniffed) type, nosniff, sandboxed CSP, private no-store. */
export declare function content(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function retry(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function unlink(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function remove(request: FastifyRequest, reply: FastifyReply): Promise<void>;
