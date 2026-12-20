import type { AuditWriter } from '../../common/audit-contract.js';
export declare function setAuditWriter(writer: AuditWriter): void;
export declare function getAuditWriter(): AuditWriter | undefined;
/**
 * The writer for an audit entry that must commit with the change it describes
 * (T-0708). Unlike the optional `getAuditWriter()?.record(...)` used for
 * best-effort events, a missing writer here is an error: skipping the audit row
 * of a permission change silently would be a compliance gap, so it fails closed.
 */
export declare function requireAuditWriter(): AuditWriter;
