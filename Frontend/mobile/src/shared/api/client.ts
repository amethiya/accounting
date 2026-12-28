import { ERROR_CODES, errorEnvelope } from '@books/shared';
import { fetch } from 'expo/fetch';

import { apiUrl } from '../config';
import { currentLanguage } from '../i18n';
import { useSession } from '../session/store';
import type { SignOutReason, Workspace } from '../session/types';

/** A failed request. The screens translate `reason`/`code`; the server's English `message` is never shown. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly reason?: string,
    readonly params?: Record<string, string | number>,
  ) {
    super(reason ?? code);
    this.name = 'ApiError';
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: object;
  /** Overrides the current workspace. `null` sends none (finding companies, signing in). */
  workspace?: Pick<Workspace, 'kind' | 'id'> | null;
  signal?: AbortSignal;
  accept?: 'json' | 'bytes';
  /** The same key twice makes one document, so a save that lost its answer can be sent again. */
  onceKey?: string;
}

interface Tokens {
  accessToken: string;
  refreshToken: string;
}

export function buildHeaders(options: RequestOptions, accessToken: string | null, current: Workspace | null): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: options.accept === 'bytes' ? '*/*' : 'application/json',
    'Accept-Language': currentLanguage(),
    // A sign-in here ends only an older phone session, never the one on the computer.
    'X-Session-Client': 'phone',
  };
  if (options.body && !(options.body instanceof FormData)) headers['Content-Type'] = 'application/json';
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  // Exactly one of the two, never both: the API refuses the pair.
  const workspace = options.workspace === undefined ? current : options.workspace;
  if (workspace?.kind === 'company') headers['X-Company-Id'] = workspace.id;
  else if (workspace?.kind === 'firm') headers['X-Scope'] = `ca_firm:${workspace.id}`;
  else if (workspace?.kind === 'platform') headers['X-Scope'] = 'platform';
  if (options.onceKey) headers['Idempotency-Key'] = options.onceKey;
  return headers;
}

/** Nulls in `params` would make the shared envelope refuse the whole error. */
function withoutNullParams(data: unknown): unknown {
  const error = (data as { error?: { params?: unknown } } | null | undefined)?.error;
  if (!error || typeof error.params !== 'object' || error.params === null) return data;
  return { error: { ...error, params: Object.fromEntries(Object.entries(error.params).filter(([, v]) => v !== null)) } };
}

export function toApiError(status: number, raw: string): ApiError {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    data = undefined;
  }
  const parsed = errorEnvelope.safeParse(withoutNullParams(data));
  if (!parsed.success) return new ApiError(status, ERROR_CODES.INTERNAL);
  const { code, reason, params } = parsed.data.error;
  return new ApiError(status, code, reason, params);
}

const ANSWER_MS = 30_000;
/** Files, and PDFs the server still has to draw. */
const SLOW_MS = 180_000;

async function send<T>(path: string, options: RequestOptions): Promise<T> {
  const { accessToken, workspace } = useSession.getState();
  // A phone that changes from Wi-Fi to mobile data can leave a request hanging for good, with a spinner that never ends.
  const stop = new AbortController();
  const cancel = () => stop.abort();
  const timer = setTimeout(cancel, options.accept === 'bytes' || options.body instanceof FormData ? SLOW_MS : ANSWER_MS);
  if (options.signal?.aborted) cancel();
  options.signal?.addEventListener('abort', cancel);
  try {
    const response = await fetch(`${apiUrl()}${path}`, {
      method: options.method ?? 'GET',
      headers: buildHeaders(options, accessToken, workspace),
      ...(options.body ? { body: options.body instanceof FormData ? options.body : JSON.stringify(options.body) } : {}),
      signal: stop.signal,
    });
    if (!response.ok) throw toApiError(response.status, await response.text());
    if (options.accept === 'bytes') return new Uint8Array(await response.arrayBuffer()) as T;
    const text = await response.text();
    return (text ? JSON.parse(text) : undefined) as T;
  } catch (error) {
    // No answer, or the signal went away in the middle of one.
    throw error instanceof ApiError ? error : new ApiError(0, ERROR_CODES.INTERNAL);
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', cancel);
  }
}

export type RefreshOutcome = 'ok' | 'ended' | 'unreachable';

function signOutReason(error: ApiError): SignOutReason {
  if (error.reason === 'SESSION_SUPERSEDED') return 'signedOutElsewhere';
  if (error.reason === 'SESSION_EXPIRED') return 'sessionExpired';
  return 'sessionEnded';
}

let refreshing: Promise<RefreshOutcome> | null = null;

/** Swaps the refresh token for a new pair. Many requests failing at once share one swap. */
export function refreshTokens(): Promise<RefreshOutcome> {
  refreshing ??= swapTokens().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

async function swapTokens(): Promise<RefreshOutcome> {
  const { refreshToken, epoch } = useSession.getState();
  if (!refreshToken) return 'ended';
  try {
    const next = await send<Tokens>('/auth/refresh', { method: 'POST', body: { refreshToken }, workspace: null });
    await useSession.getState().rotate(next.accessToken, next.refreshToken, epoch);
    return useSession.getState().epoch === epoch ? 'ok' : 'ended';
  } catch (error) {
    // Only a definite "no" ends the session. A lost signal must not sign anyone out.
    if (!(error instanceof ApiError) || error.status !== 401) return 'unreachable';
    if (useSession.getState().epoch === epoch) await useSession.getState().end(signOutReason(error));
    return 'ended';
  }
}

const NO_RETRY = new Set(['/auth/login', '/auth/refresh']);

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { epoch } = useSession.getState();
  try {
    return await send<T>(path, options);
  } catch (error) {
    if (!(error instanceof ApiError) || NO_RETRY.has(path)) throw error;
    if (error.code === ERROR_CODES.SESSION_REVOKED) {
      if (useSession.getState().epoch === epoch) await useSession.getState().end('signedOutElsewhere');
      throw error;
    }
    // A 401 means the server did nothing, so sending the same request again is safe.
    if (error.code === ERROR_CODES.UNAUTHENTICATED && (await refreshTokens()) === 'ok') return send<T>(path, options);
    throw error;
  }
}

export function query(path: string, params: Record<string, string | number | boolean | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== '') search.append(key, String(value));
  const text = search.toString();
  return text ? `${path}?${text}` : path;
}
