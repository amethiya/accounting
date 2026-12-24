import type { AuditEvent, AuditWriter } from '../../common/audit-contract.js';

/**
 * The audit module is being built by another agent in parallel and does not
 * exist yet at the time this module is written. Rather than importing its
 * repository/service directly (which would also violate HANDOFF §3.1 — a
 * module never imports another module's repository), auth depends only on
 * the `AuditWriter` interface from common/audit-contract.ts and resolves an
 * implementation lazily through this tiny registry.
 *
 * Wiring: once the lead registers the real audit module in app.ts, call
 * `setAuditWriter(theRealAuditWriter)` there too, AFTER the audit module is
 * registered and BEFORE the app starts accepting traffic. Until that call is
 * made, every audit write from this module is a no-op (logged once) rather
 * than throwing — so auth's own routes and tests work standalone.
 */

let writer: AuditWriter | undefined;
let warnedMissing = false;

export function setAuditWriter(w: AuditWriter): void {
  writer = w;
}

/** Exposed for tests that want to assert on what auth tried to record. */
export function getAuditWriter(): AuditWriter | undefined {
  return writer;
}

/** Test-only: clears a writer set by a previous test so suites don't leak state. */
export function resetAuditWriter(): void {
  writer = undefined;
  warnedMissing = false;
}

export async function recordAudit(
  event: AuditEvent,
  actor?: { userId?: string; ip?: string; requestId?: string },
): Promise<void> {
  if (!writer) {
    if (!warnedMissing) {
      console.warn('[auth] AuditWriter not wired yet — audit event dropped:', event.action);
      warnedMissing = true;
    }
    return;
  }
  await writer.record(event, actor);
}

/**
 * Every auth audit event today is account-level, not tied to a specific
 * company/partner/CA-firm — there is no natural scope for "someone logged
 * in". `platform` is used as the closest fit; flagged for the lead/audit
 * module author to confirm once AuditWriter's semantics are settled.
 */
const AUTH_SCOPE_TYPE: AuditEvent['scopeType'] = 'platform';

/** Builds an AuditEvent without ever assigning `undefined` to an optional field (exactOptionalPropertyTypes). */
export function authAuditEvent(
  action: string,
  opts: { entityType?: string; entityId?: string; summary?: Record<string, unknown> } = {},
): AuditEvent {
  return {
    action,
    scopeType: AUTH_SCOPE_TYPE,
    ...(opts.entityType !== undefined ? { entityType: opts.entityType } : {}),
    ...(opts.entityId !== undefined ? { entityId: opts.entityId } : {}),
    ...(opts.summary !== undefined ? { summary: opts.summary } : {}),
  };
}

export interface ActorContext {
  requestId?: string;
  ip?: string | null;
}

/** Builds the `actor` parameter for recordAudit, again never assigning `undefined`. */
export function buildActor(
  base: ActorContext,
  userId?: string,
): { userId?: string; ip?: string; requestId?: string } {
  return {
    ...(userId !== undefined ? { userId } : {}),
    ...(base.ip ? { ip: base.ip } : {}),
    ...(base.requestId !== undefined ? { requestId: base.requestId } : {}),
  };
}
