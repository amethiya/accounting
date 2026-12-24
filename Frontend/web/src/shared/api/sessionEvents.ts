import { API_URL } from './apiUrl.js';
import { apiFetch } from './client.js';
import type { SignOutReason } from './session-refresh.js';
import { useSessionStore } from '../model/session.store.js';

/**
 * Push logout (T-0705 D7, product-questions #27). `GET /api/v1/events` is read with `fetch` and
 * the `Authorization` header, because `EventSource` cannot send one and a token in the URL would
 * end up in logs. The frames are Server-Sent Events: `event:` and `data:` lines, a blank line
 * ends a frame, and a line starting with `:` is a heartbeat.
 *
 * The next-request fallback (a 401 `SESSION_REVOKED`, T-0208) stays as the safety net, so this
 * only has to be fast, not perfect.
 */

export const RECONNECT_FIRST_MS = 1_000;
export const RECONNECT_MAX_MS = 30_000;
/** A tab hidden for longer than this closes its stream; it resumes when the tab is shown again. */
export const HIDDEN_GRACE_MS = 5 * 60_000;

export interface SseFrame {
  event: string;
  data: string;
}

/**
 * Splits a text buffer into complete frames plus the unfinished tail. Pure, so it can be tested
 * with a fake stream. Handles `\n`, `\r\n` and `\r` line ends and multi-line `data:`.
 */
export function parseSseChunk(buffer: string): { frames: SseFrame[]; rest: string } {
  const normalised = buffer.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const parts = normalised.split('\n\n');
  const rest = parts.pop() ?? '';
  const frames: SseFrame[] = [];
  for (const part of parts) {
    let event = 'message';
    const data: string[] = [];
    let any = false;
    for (const line of part.split('\n')) {
      if (line === '' || line.startsWith(':')) continue;
      const colon = line.indexOf(':');
      const field = colon === -1 ? line : line.slice(0, colon);
      const value = colon === -1 ? '' : line.slice(colon + 1).replace(/^ /, '');
      if (field === 'event') {
        event = value;
        any = true;
      } else if (field === 'data') {
        data.push(value);
        any = true;
      }
    }
    if (any) frames.push({ event, data: data.join('\n') });
  }
  return { frames, rest };
}

/** The next reconnect delay: 1 s, doubling to 30 s. */
export function nextBackoff(previousMs: number | null): number {
  if (previousMs === null) return RECONNECT_FIRST_MS;
  return Math.min(previousMs * 2, RECONNECT_MAX_MS);
}

export function signOutReasonFor(reason: unknown): SignOutReason {
  if (reason === 'superseded') return 'signedOutElsewhere';
  if (reason === 'expired') return 'sessionExpired';
  if (reason === 'password_change') return 'passwordChanged';
  if (reason === 'mfa_reset') return 'twoStepOff';
  return 'sessionEnded';
}

function onRevoked(frame: SseFrame): boolean {
  if (frame.event !== 'session.revoked') return false;
  let reason: unknown;
  try {
    reason = (JSON.parse(frame.data) as { reason?: unknown }).reason;
  } catch {
    reason = undefined;
  }
  useSessionStore.getState().signOut(signOutReasonFor(reason));
  return true;
}

/**
 * Opens the stream and keeps it open until the returned function is called. Reconnects with
 * backoff, closes when the session ends, and pauses while the tab stays hidden.
 */
export function startSessionEvents(): () => void {
  let stopped = false;
  let controller: AbortController | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  let hiddenTimer: ReturnType<typeof setTimeout> | undefined;
  let paused = false;
  let backoff: number | null = null;

  async function connect(): Promise<void> {
    if (stopped || paused) return;
    const state = useSessionStore.getState();
    if (state.status !== 'authenticated' || !state.accessToken) return;
    controller = new AbortController();
    let received = false;
    try {
      const response = await fetch(`${API_URL}/events`, {
        headers: { Authorization: `Bearer ${state.accessToken}`, Accept: 'text/event-stream' },
        signal: controller.signal,
      });
      if (response.status === 401) {
        // The ordinary request path refreshes a stale token, or signs out on a revoked session.
        await apiFetch('/auth/me', { acting: null }).catch(() => undefined);
      } else if (response.ok && response.body) {
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!received) {
            received = true;
            backoff = null;
          }
          buffer += decoder.decode(value, { stream: true });
          const { frames, rest } = parseSseChunk(buffer);
          buffer = rest;
          if (frames.some(onRevoked)) return;
        }
      }
    } catch {
      // Network error or an abort: reconnect below unless this was a stop.
    }
    if (stopped || paused) return;
    backoff = nextBackoff(backoff);
    reconnectTimer = setTimeout(() => void connect(), backoff);
  }

  function pause(): void {
    paused = true;
    clearTimeout(reconnectTimer);
    controller?.abort();
  }

  function onVisibility(): void {
    if (document.visibilityState === 'hidden') {
      hiddenTimer = setTimeout(pause, HIDDEN_GRACE_MS);
      return;
    }
    clearTimeout(hiddenTimer);
    if (paused) {
      paused = false;
      backoff = null;
      void connect();
    }
  }

  const unsubscribe = useSessionStore.subscribe((state, previous) => {
    if (state.status !== 'authenticated' && previous.status === 'authenticated') stop();
  });
  document.addEventListener('visibilitychange', onVisibility);

  function stop(): void {
    stopped = true;
    clearTimeout(reconnectTimer);
    clearTimeout(hiddenTimer);
    controller?.abort();
    unsubscribe();
    document.removeEventListener('visibilitychange', onVisibility);
  }

  void connect();
  return stop;
}
