import type { UpdateProfileBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { ChangePasswordBody, LoginBody, MfaDisableBody, MfaVerifyBody, RefreshBody, SessionIdParams, UserIdParams } from './auth.schema.js';
export declare function login(request: FastifyRequest<{
    Body: LoginBody;
}>, reply: FastifyReply): Promise<never>;
export declare function refresh(request: FastifyRequest<{
    Body: RefreshBody;
}>, reply: FastifyReply): Promise<never>;
export declare function logout(request: FastifyRequest, reply: FastifyReply): Promise<never>;
export declare function changePassword(request: FastifyRequest<{
    Body: ChangePasswordBody;
}>, reply: FastifyReply): Promise<never>;
export declare function enrollMfa(request: FastifyRequest, reply: FastifyReply): Promise<never>;
export declare function verifyMfa(request: FastifyRequest<{
    Body: MfaVerifyBody;
}>, reply: FastifyReply): Promise<never>;
export declare function disableMfa(request: FastifyRequest<{
    Body: MfaDisableBody;
}>, reply: FastifyReply): Promise<never>;
export declare function getMe(request: FastifyRequest, reply: FastifyReply): Promise<never>;
export declare function getProfile(request: FastifyRequest, reply: FastifyReply): Promise<never>;
export declare function updateProfile(request: FastifyRequest<{
    Body: UpdateProfileBody;
}>, reply: FastifyReply): Promise<never>;
export declare function listSessions(request: FastifyRequest<{
    Params: UserIdParams;
}>, reply: FastifyReply): Promise<never>;
export declare function revokeSession(request: FastifyRequest<{
    Params: SessionIdParams;
}>, reply: FastifyReply): Promise<never>;
/**
 * GET /api/v1/events — design doc §4.1. One SSE stream per connection, bound
 * to the caller's `sid`. Fastify's normal response lifecycle is bypassed via
 * `reply.hijack()` because this response never "completes" the ordinary way;
 * it stays open until the client disconnects or its session is revoked.
 */
export declare function streamEvents(request: FastifyRequest, reply: FastifyReply): Promise<undefined>;
