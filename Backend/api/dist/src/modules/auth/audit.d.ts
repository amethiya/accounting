import type { AuditEvent, AuditWriter } from '../../common/audit-contract.js';
export declare function setAuditWriter(w: AuditWriter): void;
/** Exposed for tests that want to assert on what auth tried to record. */
export declare function getAuditWriter(): AuditWriter | undefined;
/** Test-only: clears a writer set by a previous test so suites don't leak state. */
export declare function resetAuditWriter(): void;
export declare function recordAudit(event: AuditEvent, actor?: {
    userId?: string;
    ip?: string;
    requestId?: string;
}): Promise<void>;
/** Builds an AuditEvent without ever assigning `undefined` to an optional field (exactOptionalPropertyTypes). */
export declare function authAuditEvent(action: string, opts?: {
    entityType?: string;
    entityId?: string;
    summary?: Record<string, unknown>;
}): AuditEvent;
export interface ActorContext {
    requestId?: string;
    ip?: string | null;
}
/** Builds the `actor` parameter for recordAudit, again never assigning `undefined`. */
export declare function buildActor(base: ActorContext, userId?: string): {
    userId?: string;
    ip?: string;
    requestId?: string;
};
