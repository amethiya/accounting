import type { UpdateProfileBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as passwordReset from './auth.password-reset.js';
import type {
  ChangePasswordBody,
  ForgotPasswordBody,
  LoginBody,
  MfaDisableBody,
  MfaEnrollBody,
  MfaVerifyBody,
  RefreshBody,
  ResetPasswordBody,
  SessionIdParams,
  UserIdParams,
} from './auth.schema.js';
import * as authService from './auth.service.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import { clearRefreshCookie, issueTokens, presentedRefreshToken, sessionKind } from '../../common/session-tokens.js';
import type { SessionEvent } from '../../lib/session-events.js';
import { subscribeSessionEvents, unsubscribeSessionEvents } from '../../lib/session-events.js';
import { finalizeRequestTransaction } from '../../plugins/tenancy.plugin.js';
import * as brandingService from '../branding/branding.service.js';

/**
 * Translates HTTP ↔ service (HANDOFF §3.1) — no business logic here. Signing the access token and handing over the
 * refresh token are HTTP concerns too: `common/session-tokens.ts`.
 */

function requestMeta(request: FastifyRequest): { userAgent: string | null; ipAddress: string | null; requestId: string; client: 'web' | 'phone' } {
  return {
    userAgent: request.headers['user-agent'] ?? null,
    ipAddress: request.ip,
    requestId: request.id,
    client: sessionKind(request),
  };
}

export async function login(request: FastifyRequest<{ Body: LoginBody }>, reply: FastifyReply) {
  const { email, password, mfaCode, newPassword } = request.body;
  const result = await authService.login(email, password, mfaCode, requestMeta(request), newPassword).catch((error: unknown) => {
    if (error instanceof AppError && error.reason === 'AUTH_MFA_REQUIRED') return null;
    throw error;
  });
  // Being asked for the code is the next step of signing in, not a failure: every client reads it from a 200.
  if (!result) return reply.status(HTTP_STATUS.OK).send({ mfaRequired: true });

  return reply.status(HTTP_STATUS.OK).send({
    ...(await issueTokens(request, reply, result)),
    user: result.user,
    defaultScope: result.defaultScope,
    permissions: result.permissions,
  });
}

export async function refresh(request: FastifyRequest<{ Body: RefreshBody }>, reply: FastifyReply) {
  const { refreshToken, userId } = request.body;
  const result = await authService.refresh(presentedRefreshToken(request, refreshToken), request.log, userId);
  return reply.status(HTTP_STATUS.OK).send(await issueTokens(request, reply, result));
}

export async function logout(request: FastifyRequest, reply: FastifyReply) {
  // auth.plugin.ts guarantees request.auth is set for a non-public route.
  const auth = request.auth;
  if (auth) {
    await authService.logout(auth.sessionId, auth.userId, requestMeta(request));
  }
  clearRefreshCookie(request, reply);
  return reply.status(HTTP_STATUS.NO_CONTENT).send();
}

export async function changePassword(request: FastifyRequest<{ Body: ChangePasswordBody }>, reply: FastifyReply) {
  const auth = request.auth;
  if (!auth) return reply.status(HTTP_STATUS.UNAUTHORIZED).send();
  await authService.changePassword(auth.userId, request.body.currentPassword, request.body.newPassword, requestMeta(request));
  return reply.status(HTTP_STATUS.NO_CONTENT).send();
}

export async function forgotPassword(request: FastifyRequest<{ Body: ForgotPasswordBody }>, reply: FastifyReply) {
  await passwordReset.requestPasswordReset(request.body.email);
  return reply.status(HTTP_STATUS.NO_CONTENT).send();
}

export async function resetPassword(request: FastifyRequest<{ Body: ResetPasswordBody }>, reply: FastifyReply) {
  await passwordReset.resetPassword(request.body.token, request.body.newPassword, requestMeta(request));
  return reply.status(HTTP_STATUS.NO_CONTENT).send();
}

export async function enrollMfa(request: FastifyRequest<{ Body: MfaEnrollBody }>, reply: FastifyReply) {
  const auth = request.auth;
  if (!auth || !request.pg || !request.tenancy) return reply.status(HTTP_STATUS.UNAUTHORIZED).send();
  const appName = await brandingService.getShownBrandName(request.pg, request.headers.origin, request.tenancy);
  const result = await authService.enrollMfa(auth.userId, request.body.password, appName);
  return reply.status(HTTP_STATUS.OK).send(result);
}

export async function verifyMfa(request: FastifyRequest<{ Body: MfaVerifyBody }>, reply: FastifyReply) {
  const auth = request.auth;
  if (!auth) return reply.status(HTTP_STATUS.UNAUTHORIZED).send();
  const recoveryCodes = await authService.verifyMfaEnrollment(auth.userId, request.body.code, requestMeta(request));
  return reply.status(HTTP_STATUS.OK).send({ recoveryCodes });
}

export async function disableMfa(request: FastifyRequest<{ Body: MfaDisableBody }>, reply: FastifyReply) {
  const auth = request.auth;
  if (!auth) return reply.status(HTTP_STATUS.UNAUTHORIZED).send();
  await authService.disableMfa(auth.userId, request.body.password, requestMeta(request));
  return reply.status(HTTP_STATUS.NO_CONTENT).send();
}

export async function getMe(request: FastifyRequest, reply: FastifyReply) {
  const auth = request.auth;
  if (!auth) return reply.status(HTTP_STATUS.UNAUTHORIZED).send();
  const me = await authService.getMe(auth.userId);
  return reply.status(HTTP_STATUS.OK).send(me);
}

export async function getProfile(request: FastifyRequest, reply: FastifyReply) {
  const auth = request.auth;
  if (!auth) return reply.status(HTTP_STATUS.UNAUTHORIZED).send();
  return reply.status(HTTP_STATUS.OK).send(await authService.getProfile(auth.userId));
}

export async function updateProfile(request: FastifyRequest<{ Body: UpdateProfileBody }>, reply: FastifyReply) {
  const auth = request.auth;
  if (!auth) return reply.status(HTTP_STATUS.UNAUTHORIZED).send();
  return reply.status(HTTP_STATUS.OK).send(await authService.updateProfile(auth.userId, request.body, requestMeta(request)));
}

export async function listSessions(request: FastifyRequest<{ Params: UserIdParams }>, reply: FastifyReply) {
  // rbac.plugin.ts guarantees request.tenancy for a route declaring
  // `requiredPermission` (which this one does) — defensive check only.
  if (!request.tenancy) return reply.status(HTTP_STATUS.FORBIDDEN).send();
  const sessions = await authService.listSessions(request.params.userId, request.tenancy);
  return reply.status(HTTP_STATUS.OK).send(sessions);
}

export async function revokeSession(request: FastifyRequest<{ Params: SessionIdParams }>, reply: FastifyReply) {
  const auth = request.auth;
  if (!auth) return reply.status(HTTP_STATUS.UNAUTHORIZED).send();
  if (!request.tenancy) return reply.status(HTTP_STATUS.FORBIDDEN).send();
  await authService.adminRevokeSession(request.params.userId, request.params.sid, requestMeta(request), auth.userId, request.tenancy);
  return reply.status(HTTP_STATUS.NO_CONTENT).send();
}

const HEARTBEAT_INTERVAL_MS = 25_000;

/**
 * GET /api/v1/events — design doc §4.1. One SSE stream per connection, bound
 * to the caller's `sid`. Fastify's normal response lifecycle is bypassed via
 * `reply.hijack()` because this response never "completes" the ordinary way;
 * it stays open until the client disconnects or its session is revoked.
 */
export async function streamEvents(request: FastifyRequest, reply: FastifyReply) {
  const auth = request.auth;
  if (!auth) {
    return reply.status(HTTP_STATUS.UNAUTHORIZED).send();
  }

  // T-0604 D4: release the pooled transaction before the long-lived stream.
  await finalizeRequestTransaction(request);
  reply.hijack();
  // hijack() bypasses @fastify/cors and helmet's onSend hooks, so the headers a
  // cross-origin fetch needs are written by hand. The cors plugin is configured
  // with `origin: true` (reflect any request origin) and no credentials, so this
  // mirrors that; keep in sync with security.plugin.ts.
  const origin = request.headers.origin;
  reply.raw.writeHead(HTTP_STATUS.OK, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    ...(origin ? { 'Access-Control-Allow-Origin': origin } : {}),
    Vary: 'Origin',
    'Cross-Origin-Resource-Policy': 'cross-origin',
  });
  // Flush now so the client's fetch resolves immediately, not at the first heartbeat.
  reply.raw.write(':ok\n\n');
  reply.raw.flushHeaders();

  const sid = auth.sessionId;

  const handler = (event: SessionEvent): void => {
    if (event.sid !== sid) return;
    reply.raw.write(`event: ${event.type}\ndata: ${JSON.stringify({ sid: event.sid, reason: event.reason, at: event.at })}\n\n`);
    cleanup();
    reply.raw.end();
  };

  const heartbeat = setInterval(() => {
    reply.raw.write(':heartbeat\n\n');
  }, HEARTBEAT_INTERVAL_MS);

  function cleanup(): void {
    clearInterval(heartbeat);
    unsubscribeSessionEvents(handler);
  }

  subscribeSessionEvents(handler);
  request.raw.on('close', cleanup);
}
