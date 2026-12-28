import type { MyPermissionsResponse } from '@books/shared';

import { useSessionStore } from './session.store.js';
import type { ActingContext, ContextVia } from './session.store.js';
import { ApiError } from '../api/client.js';
import { getMyPermissions, switchCompany } from '../api/practice.js';

/**
 * The two server round-trips that move the app between contexts (T-0603 D2, D3). Kept out of
 * React so the sign-in/bootstrap sync and the switcher share one implementation.
 *
 * Every step happens in a fixed order so the shell never shows the previous context:
 * `syncing` first (the shell swaps to skeletons), then the context, then the server's
 * permission set for it, then `ready`.
 */

function resolvedOf(response: MyPermissionsResponse): ActingContext | null {
  if (response.companyId) return { kind: 'company', companyId: response.companyId };
  const scope = response.scope;
  if (scope && scope.scopeType !== 'company') {
    return { kind: 'scope', scopeType: scope.scopeType, scopeId: scope.scopeId };
  }
  return null;
}

function applyResponse(response: MyPermissionsResponse): void {
  const via: ContextVia | null = response.via
    ? { scopeType: response.via.scopeType, scopeId: response.via.scopeId, name: response.via.name }
    : null;
  useSessionStore.getState().applyServerContext({
    permissions: response.permissions,
    via,
    resolved: resolvedOf(response),
    supportAccessUntil: response.supportAccess?.expiresAt ?? null,
  });
}

/**
 * After sign-in or a page reload: replace the advisory login snapshot with the server's answer
 * for the stored context (D2). A context the server now refuses (an engagement ended, a company
 * revoked) is dropped and the answer for "no context" is used instead. A network failure keeps
 * the snapshot (advisory; the server still decides every request).
 */
export async function syncActingContext(): Promise<void> {
  const store = useSessionStore.getState();
  const epoch = store.sessionEpoch;
  store.setContextStatus('syncing');
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await getMyPermissions();
      if (useSessionStore.getState().sessionEpoch !== epoch) return;
      applyResponse(response);
      return;
    } catch (error) {
      if (useSessionStore.getState().sessionEpoch !== epoch) return;
      const state = useSessionStore.getState();
      // A busy server (429) says nothing about the context either: treat it like a network failure, never as a refusal,
      // or a rate-limited reload would drop the client the accountant had open.
      if (error instanceof ApiError && (error.status === 0 || error.status === 429 || error.status >= 500)) {
        state.setContextStatus('ready');
        return;
      }
      if (state.actingContext !== null && attempt === 0) {
        state.setActingContext(null);
        continue;
      }
      // Fail closed: nothing is permitted until the server says so.
      state.applyServerContext({ permissions: [], via: null, resolved: null });
      return;
    }
  }
}

let switching: Promise<void> | null = null;

/**
 * One switch (D3). Company targets also call `POST /companies/:id/switch`, which writes the
 * audit row. `beforeReady` runs once the new permissions are known but while the shell still
 * shows skeletons: the caller navigates there, so the old route never renders under the new
 * context, not even for a frame. On any failure the previous context and permissions are restored and the error is
 * rethrown for the caller to show.
 */
export function switchActingContext(target: ActingContext, beforeReady?: () => void): Promise<void> {
  if (switching) return switching;
  const run = (async () => {
    const before = useSessionStore.getState();
    const previous = {
      context: before.actingContext,
      permissions: before.permissions,
      via: before.via,
      resolved: before.resolvedContext,
      supportAccessUntil: before.supportAccessUntil,
    };
    const epoch = before.sessionEpoch;
    before.setContextStatus('syncing');
    try {
      if (target.kind === 'company') {
        await switchCompany(target.companyId);
      }
      useSessionStore.getState().setActingContext(target);
      const response = await getMyPermissions(target);
      if (useSessionStore.getState().sessionEpoch !== epoch) return;
      if (beforeReady) {
        beforeReady();
        // Let the router commit the new route while the skeleton still covers it.
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        if (useSessionStore.getState().sessionEpoch !== epoch) return;
      }
      applyResponse(response);
    } catch (error) {
      if (useSessionStore.getState().sessionEpoch === epoch) {
        const state = useSessionStore.getState();
        state.setActingContext(previous.context);
        state.applyServerContext({ permissions: previous.permissions, via: previous.via, resolved: previous.resolved, supportAccessUntil: previous.supportAccessUntil });
      }
      throw error;
    }
  })().finally(() => {
    switching = null;
  });
  switching = run;
  return run;
}
