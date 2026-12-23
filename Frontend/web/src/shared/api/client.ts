import { ERROR_CODES, errorEnvelope } from '@books/shared';
import type { ErrorCode } from '@books/shared';

import { API_URL } from './apiUrl.js';
import { refreshSession } from './session-refresh.js';
import { useSessionStore } from '../model/session.store.js';
import type { ActingContext } from '../model/session.store.js';

/** Tells the API to keep this portal's refresh token in an httpOnly cookie (its `common/session-tokens.ts`). */
const SESSION_CLIENT = 'web';

/**
 * `/auth/login` and `/auth/refresh` never go through the refresh/retry
 * interceptor below (T-0208): `/auth/login` has no token yet to be
 * unauthenticated about, and `/auth/refresh` is what the interceptor itself
 * calls — intercepting it would recurse. A failure from either propagates to
 * its caller untouched.
 */
const INTERCEPTOR_EXEMPT_PATHS = new Set(['/auth/login', '/auth/refresh']);

/** A typed error carrying the shared error-envelope code (HANDOFF §6.5), instead
 * of a raw fetch/HTTP error leaking into the UI. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: ErrorCode | string;
  readonly fields?: Record<string, string[]> | undefined;
  /** Fine-grained reason the UI translates (`errors:reason.<REASON>`), T-0502. */
  readonly reason?: string | undefined;
  /** Values the reason's wording needs. */
  readonly params?: Record<string, string | number> | undefined;
  /** The same problems as `fields`, as codes (`validation:code.<CODE>`). */
  readonly fieldIssues?: Record<string, FieldIssueWire[]> | undefined;
  /** From a `Retry-After` header, when the browser may read it (T-0605 D7). */
  readonly retryAfterMs?: number | undefined;

  constructor(
    status: number,
    code: ErrorCode | string,
    message: string,
    fields?: Record<string, string[]>,
    extra: ApiErrorExtra = {},
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fields = fields;
    this.reason = extra.reason;
    this.params = extra.params;
    this.fieldIssues = extra.fieldIssues;
    this.retryAfterMs = extra.retryAfterMs;
  }
}

/** Wire shape of one field-level problem. */
export interface FieldIssueWire {
  code: string;
  params?: Record<string, string | number> | undefined;
}

export interface ApiErrorExtra {
  reason?: string | undefined;
  params?: Record<string, string | number> | undefined;
  fieldIssues?: Record<string, FieldIssueWire[]> | undefined;
  retryAfterMs?: number | undefined;
}

export interface ApiFetchOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | undefined;
  body?: unknown;
  /** Sent as X-Company-Id when a company is active (HANDOFF §6.5). Overrides `activeCompanyId` from the session store when given explicitly. */
  companyId?: string | undefined;
  /**
   * Overrides the store's acting context for this one request (T-0603 D1). `null` sends neither
   * header: used by the scope-independent routes (discovery, switch, `/me/scopes`), which must
   * work whatever the current context is, even a stale one.
   */
  acting?: ActingContext | null | undefined;
  signal?: AbortSignal | undefined;
  /** Extra request headers, passed through as given (T-0805: `Idempotency-Key`). Never overrides the auth or tenant headers. */
  headers?: Record<string, string> | undefined;
  /** `'blob'` returns a {@link BlobDownload} for a 2xx response (T-0411 WP-E); errors are still the JSON envelope. */
  responseType?: 'json' | 'blob' | undefined;
}

/** A file response: the bytes plus the server's `Content-Disposition` header, if the browser may read it. */
export interface BlobDownload {
  blob: Blob;
  contentDisposition: string | null;
  /** The full response headers, for the few downloads that carry extra facts (T-1912: `X-Gst-Readiness-Errors`). */
  headers?: Headers;
}

type RawResult<T> = { ok: true; data: T } | { ok: false; error: ApiError };

/**
 * An error's `params` may carry nulls (the receipt duplicate answer names an expense that may not exist); the shared envelope
 * schema takes strings and numbers only and would refuse the whole envelope. Nulls are dropped before parsing, so the reason
 * and the params that do have values still reach the UI (T-1512 D7).
 */
function dropNullParams(data: unknown): unknown {
  if (typeof data !== 'object' || data === null) return data;
  const error = (data as { error?: unknown }).error;
  if (typeof error !== 'object' || error === null) return data;
  const params = (error as { params?: unknown }).params;
  if (typeof params !== 'object' || params === null) return data;
  const kept = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== null));
  return { ...data, error: { ...error, params: kept } };
}

/** `platform`, `partner:<uuid>` or `ca_firm:<uuid>` (T-0601 D6). */
export function scopeHeaderValue(scope: Extract<ActingContext, { kind: 'scope' }>): string {
  return scope.scopeType === 'platform' || !scope.scopeId ? 'platform' : `${scope.scopeType}:${scope.scopeId}`;
}

function buildHeaders(options: ApiFetchOptions): Record<string, string> {
  const headers: Record<string, string> = { Accept: options.responseType === 'blob' ? '*/*' : 'application/json', 'X-Session-Client': SESSION_CLIENT };
  // A FormData body is sent unchanged and WITHOUT a Content-Type: the browser
  // must add `multipart/form-data; boundary=…` itself (T-0411 WP-B).
  if (options.body !== undefined && !(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }

  const session = useSessionStore.getState();
  if (session.accessToken) {
    headers.Authorization = `Bearer ${session.accessToken}`;
  }

  // Exactly one of the two headers, never both: the API refuses the pair (T-0601 D6).
  if (options.companyId) {
    headers['X-Company-Id'] = options.companyId;
  } else {
    const acting = options.acting !== undefined ? options.acting : session.actingContext;
    if (acting?.kind === 'company') {
      headers['X-Company-Id'] = acting.companyId;
    } else if (acting?.kind === 'scope') {
      headers['X-Scope'] = scopeHeaderValue(acting);
    }
  }

  if (options.headers) {
    for (const [name, value] of Object.entries(options.headers)) {
      if (!(name in headers)) headers[name] = value;
    }
  }

  return headers;
}

async function rawFetch<T>(path: string, options: ApiFetchOptions, headers: Record<string, string>): Promise<RawResult<T>> {
  let response: Response;
  try {
    // Built up conditionally rather than passing `undefined` for absent
    // options: `exactOptionalPropertyTypes` treats an explicit undefined as a
    // different thing from an omitted property.
    const init: RequestInit = { method: options.method ?? 'GET', headers, credentials: 'include' };
    if (options.body !== undefined) {
      init.body = options.body instanceof FormData ? options.body : JSON.stringify(options.body);
    }
    if (options.signal) {
      init.signal = options.signal;
    }
    response = await fetch(`${API_URL}${path}`, init);
  } catch {
    // Network failure, DNS failure, connection refused (API down) — the app
    // must degrade gracefully rather than throw an uncaught rejection.
    return { ok: false, error: new ApiError(0, ERROR_CODES.INTERNAL, 'Could not reach the API server.') };
  }

  if (response.ok && options.responseType === 'blob') {
    const download: BlobDownload = {
      blob: await response.blob(),
      contentDisposition: response.headers.get('Content-Disposition'),
      headers: response.headers,
    };
    return { ok: true, data: download as T };
  }

  const raw = await response.text();
  let data: unknown;
  try {
    data = raw ? JSON.parse(raw) : undefined;
  } catch {
    // A proxy's HTML 502 page, say: not the JSON envelope. Falls through to the generic error.
    data = undefined;
  }

  if (!response.ok) {
    const parsed = errorEnvelope.safeParse(dropNullParams(data));
    const retryAfterSeconds = Number(response.headers.get('Retry-After'));
    const retryAfterMs = Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0 ? retryAfterSeconds * 1000 : undefined;
    const error = parsed.success
      ? new ApiError(response.status, parsed.data.error.code, parsed.data.error.message, parsed.data.error.fields, {
          reason: parsed.data.error.reason,
          params: parsed.data.error.params,
          fieldIssues: parsed.data.error.fieldIssues,
          retryAfterMs,
        })
      : new ApiError(response.status, ERROR_CODES.INTERNAL, `Request failed with status ${response.status}.`, undefined, {
          retryAfterMs,
        });
    return { ok: false, error };
  }

  return { ok: true, data: data as T };
}

/**
 * Single-flight in-progress refresh, shared across every caller (T-0208 AC
 * #5): ten requests failing with `401 UNAUTHENTICATED` at once must produce
 * exactly one `/auth/refresh` call, not ten. Module-level rather than
 * per-request so concurrent callers all await the same promise.
 */
let refreshInFlight: Promise<boolean> | null = null;

/**
 * A sign-out must not leave a stale in-flight marker behind: without this, a
 * refresh started under a session that then got signed out (e.g. by
 * `SESSION_REVOKED`) would still occupy `refreshInFlight` until it settles,
 * so a *new* session's own 401 would wait on — and be at the mercy of — that
 * unrelated stale attempt instead of starting its own (T-0208 rejection fix).
 * `ensureFreshAccessToken`'s `finally` below is identity-checked so it can't
 * stomp on a newer attempt that claims the slot after this fires.
 */
useSessionStore.subscribe((state, prevState) => {
  if (state.status === 'anonymous' && prevState.status !== 'anonymous') {
    refreshInFlight = null;
  }
});

async function ensureFreshAccessToken(): Promise<boolean> {
  if (!refreshInFlight) {
    const inFlight: Promise<boolean> = performRefresh().finally(() => {
      // Only clear the slot if it still refers to this attempt — the
      // subscription above may already have cleared it and let a newer
      // refresh claim it, and this stale attempt settling later must not
      // wipe out that newer one.
      if (refreshInFlight === inFlight) {
        refreshInFlight = null;
      }
    });
    refreshInFlight = inFlight;
  }
  return refreshInFlight;
}

async function performRefresh(): Promise<boolean> {
  // Captured before the network round-trip so a sign-out (or a fresh
  // sign-in) that happens while this refresh is in flight can be detected
  // when the response lands (T-0208 rejection fix).
  const epoch = useSessionStore.getState().sessionEpoch;
  const outcome = await refreshSession();
  if (outcome.kind === 'ok') {
    useSessionStore.getState().applyRefresh(outcome.tokens, epoch);
    return true;
  }
  // A transient failure (network, 429, 5xx) keeps the session: the caller just sees its
  // original 401 and may retry later (T-0605 D7). Only a definitive 401 ends it, and only if
  // the epoch is unchanged, so an unrelated newer session is never torn down (T-0208).
  if (useSessionStore.getState().sessionEpoch === epoch) {
    if (outcome.kind === 'none') {
      // Storage is empty or holds another user's session: end this tab's session without
      // clearing storage, the same as the cross-tab handler (T-0605 review follow-up).
      useSessionStore.getState().endLocalSession();
    } else if (outcome.kind === 'ended') {
      useSessionStore.getState().signOut(outcome.reason);
    }
  }
  return false;
}

async function performRequest<T>(path: string, options: ApiFetchOptions, isRetry: boolean): Promise<T> {
  const headers = buildHeaders(options);
  const result = await rawFetch<T>(path, options, headers);
  if (result.ok) {
    return result.data;
  }

  const { error } = result;

  if (!INTERCEPTOR_EXEMPT_PATHS.has(path)) {
    if (error.code === ERROR_CODES.SESSION_REVOKED) {
      // Terminal — never attempt a refresh on a revoked session (T-0208
      // decision #3); fighting the single-active-session design.
      useSessionStore.getState().signOut('signedOutElsewhere');
      throw error;
    }

    // A wrong password typed by someone signed in is not an ended session: sending it again would count as a second wrong try.
    if (error.code === ERROR_CODES.UNAUTHENTICATED && error.reason !== 'AUTH_PASSWORD_INCORRECT' && !isRetry) {
      const refreshed = await ensureFreshAccessToken();
      if (refreshed) {
        return performRequest<T>(path, options, true);
      }
      throw error;
    }
  }

  throw error;
}

/**
 * Typed fetch client for the Vitta - Finance API.
 *
 * Attaches `Authorization: Bearer` when a token is held and `X-Company-Id`
 * when a company is active, maps the shared `{ error: { code, message,
 * fields } }` envelope to a typed `ApiError`, and — for everything except
 * `/auth/login` and `/auth/refresh` — runs a single-flight silent refresh on
 * `401 UNAUTHENTICATED` with one transparent replay, and a hard sign-out on
 * `401 SESSION_REVOKED` (T-0208).
 */
export async function apiFetch<T>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  return performRequest<T>(path, options, false);
}

/**
 * Fetches a file (T-0411 WP-E). Same auth and company headers, the same
 * single-flight refresh and the same `ApiError` mapping as `apiFetch`; only a
 * 2xx response differs, returning the blob instead of parsed JSON.
 */
export async function apiFetchBlob(path: string, query: object = {}, signal?: AbortSignal, companyId?: string): Promise<BlobDownload> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    params.set(key, String(value));
  }
  const qs = params.toString();
  return performRequest<BlobDownload>(qs ? `${path}?${qs}` : path, { responseType: 'blob', signal, ...(companyId ? { companyId } : {}) }, false);
}
