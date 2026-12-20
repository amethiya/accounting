import type { FastifyPluginAsync } from 'fastify';
import fp from 'fastify-plugin';

import { auditWriter } from '../modules/audit/audit.service.js';
import { setAuditWriter as setAuthAuditWriter } from '../modules/auth/audit.js';
import { setAuditWriter as setRbacAuditWriter } from '../modules/rbac/rbac.audit.js';

/**
 * Hands the audit writer to the modules that need it.
 *
 * Auth and RBAC depend on the `AuditWriter` interface rather than importing
 * this module's service directly, so neither reaches into another module's
 * internals (HANDOFF §3.1, §9.12) and both stay testable with a stub. This
 * plugin is where the real implementation is injected, and it must be
 * registered before any route that records an audit entry.
 */
export const auditPlugin: FastifyPluginAsync = fp(async () => {
  setAuthAuditWriter(auditWriter);
  setRbacAuditWriter(auditWriter);
});
