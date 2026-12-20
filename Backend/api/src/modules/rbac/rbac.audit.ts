import type { AuditWriter } from '../../common/audit-contract.js';

/**
 * How rbac depends on the audit module without importing it directly
 * (HANDOFF §3.1: a module never reaches into another module's internals).
 *
 * The audit module (owned by another agent, built alongside this one) is
 * expected to call `setAuditWriter()` once, from app.ts, after it registers.
 * Until that happens — including for the whole lifetime of this module's own
 * unit tests — `getAuditWriter()` returns `undefined` and every call site in
 * rbac.service.ts treats that as a no-op (`getAuditWriter()?.record(...)`)
 * rather than throwing. That is what lets this module compile, start and be
 * tested before the audit module exists.
 */
let auditWriter: AuditWriter | undefined;

export function setAuditWriter(writer: AuditWriter): void {
  auditWriter = writer;
}

export function getAuditWriter(): AuditWriter | undefined {
  return auditWriter;
}

/**
 * The writer for an audit entry that must commit with the change it describes
 * (T-0708). Unlike the optional `getAuditWriter()?.record(...)` used for
 * best-effort events, a missing writer here is an error: skipping the audit row
 * of a permission change silently would be a compliance gap, so it fails closed.
 */
export function requireAuditWriter(): AuditWriter {
  if (!auditWriter) {
    throw new Error('rbac: no audit writer is wired; refusing to change permissions without an audit entry.');
  }
  return auditWriter;
}
