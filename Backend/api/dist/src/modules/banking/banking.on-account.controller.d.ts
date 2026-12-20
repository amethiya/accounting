import type { FastifyReply, FastifyRequest } from 'fastify';
export { companyGuard } from './banking.settlements.controller.js';
export declare function list(request: FastifyRequest, reply: FastifyReply): Promise<void>;
export declare function detail(request: FastifyRequest, reply: FastifyReply): Promise<void>;
/** `banking.edit`; matching posted money is a posted change in a practice-controlled company (D5, Q-REV-19 A). */
export declare function put(request: FastifyRequest, reply: FastifyReply): Promise<void>;
