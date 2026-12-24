import type { CookieSerializeOptions } from '@fastify/cookie';
import type { FastifyReply, FastifyRequest } from 'fastify';

import { API_PREFIX } from '../config/constants.js';
import { env } from '../config/env.js';
import { ACCESS_TOKEN_TTL_SECONDS, REFRESH_TOKEN_TTL_SECONDS } from '../lib/tokens.js';

/**
 * How a refresh token reaches the client.
 *
 * A browser portal names itself in `X-Session-Client`. It gets the refresh token in an httpOnly cookie that page scripts
 * cannot read, and never in the answer. Any other client gets the token in the answer; the phone app, which calls itself
 * `phone`, keeps it in the phone's own secure store.
 *
 * Each portal has its own cookie, so a person can be signed in to both in one browser. `SameSite=Strict` keeps the cookie
 * off requests started by other sites, so the API and the portals must share one site (`app.example.in`, `api.example.in`).
 */
const SESSION_CLIENTS = ['web', 'admin'] as const;
type SessionClient = (typeof SESSION_CLIENTS)[number];

const SESSION_CLIENT_HEADER = 'x-session-client';

const COOKIE_OPTIONS: CookieSerializeOptions = {
  httpOnly: true,
  sameSite: 'strict',
  // A browser drops a Secure cookie on plain HTTP, so a server that has no domain name yet could not keep anyone signed in.
  secure: env.NODE_ENV === 'production' && new URL(env.WEB_APP_URL).protocol === 'https:',
  path: `${API_PREFIX}/auth`,
};

const cookieName = (client: SessionClient): string => `vitta_refresh_${client}`;

function sessionClient(request: FastifyRequest): SessionClient | null {
  const value = request.headers[SESSION_CLIENT_HEADER];
  return SESSION_CLIENTS.find((client) => client === value) ?? null;
}

/** One person can be signed in on one phone and one computer; a new sign-in replaces only its own kind (T-5901). */
export const sessionKind = (request: FastifyRequest): 'web' | 'phone' => (request.headers[SESSION_CLIENT_HEADER] === 'phone' ? 'phone' : 'web');

export interface IssuedTokens {
  accessToken: string;
  accessTokenExpiresInSeconds: number;
  /** Absent for a browser portal, which holds it in the cookie. */
  refreshToken?: string;
  refreshTokenExpiresInSeconds: number;
}

/** Signs the access token and hands over the refresh token the way this client keeps it. */
export async function issueTokens(
  request: FastifyRequest,
  reply: FastifyReply,
  session: { accessTokenPayload: { sub: string; sid: string }; refreshToken: string },
): Promise<IssuedTokens> {
  const accessToken = await reply.jwtSign(session.accessTokenPayload, { expiresIn: ACCESS_TOKEN_TTL_SECONDS });
  const client = sessionClient(request);
  if (client) void reply.setCookie(cookieName(client), session.refreshToken, { ...COOKIE_OPTIONS, maxAge: REFRESH_TOKEN_TTL_SECONDS });
  return {
    accessToken,
    accessTokenExpiresInSeconds: ACCESS_TOKEN_TTL_SECONDS,
    ...(client ? {} : { refreshToken: session.refreshToken }),
    refreshTokenExpiresInSeconds: REFRESH_TOKEN_TTL_SECONDS,
  };
}

/** The refresh token this request presents: a portal's cookie, or the body of any other client. */
export function presentedRefreshToken(request: FastifyRequest, bodyToken: string | undefined): string | undefined {
  const client = sessionClient(request);
  return client ? request.cookies[cookieName(client)] : bodyToken;
}

export function clearRefreshCookie(request: FastifyRequest, reply: FastifyReply): void {
  const client = sessionClient(request);
  if (client) void reply.clearCookie(cookieName(client), COOKIE_OPTIONS);
}
