import type { ApiError } from '../../../shared/api/client.js';

/**
 * Seconds to wait after a rate-limited answer, or null when the error is not one. A global 429 is
 * `REQUEST_RATE_LIMITED` with a `Retry-After` header (read as `retryAfterMs`) and, when the server
 * puts it there, `params.retryAfterSeconds`. The per-token limiter has no wait time: it counts as
 * a short, fixed wait.
 */
export function rateLimitSeconds(error: ApiError): number | null {
  if (error.reason === 'REQUEST_RATE_LIMITED' || error.status === 429) {
    const fromParams = Number(error.params?.retryAfterSeconds);
    if (Number.isFinite(fromParams) && fromParams > 0) return Math.ceil(fromParams);
    if (error.retryAfterMs !== undefined) return Math.ceil(error.retryAfterMs / 1000);
    return 30;
  }
  if (error.reason === 'USERS_INVITATION_RATE_LIMITED') return 30;
  return null;
}
