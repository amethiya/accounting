import { ApiError } from '../../../shared/api/client.js';

const CHANGED_REASONS: ReadonlySet<string> = new Set(['CLIENT_REQUEST_VERSION_CONFLICT', 'CLIENT_REQUEST_STATE_INVALID']);

/**
 * True when the request moved on while the person was looking at it: someone changed it (version conflict), or already
 * resolved / cancelled / reopened it so the action no longer fits (state invalid). Both read as "This request changed.
 * Reload to see the latest." (T-1811 D7), because the server checks the state before the version.
 */
export function isRequestChangedError(error: unknown): boolean {
  return error instanceof ApiError && error.reason !== undefined && CHANGED_REASONS.has(error.reason);
}
