import {
  auditDetailHandler,
  auditFacetsHandler,
  exportAuditHandler,
  listAuditHandler,
} from './audit.controller.js';
import {
  auditDetailResponse,
  auditExportBody,
  auditFacetsQuery,
  auditFacetsResponse,
  auditIdParams,
  auditListQuery,
  auditListResponse,
} from './audit.schema.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * The audit trail is readable, never writable over HTTP: entries are written by the modules that cause them
 * (HANDOFF 9.3). Only GET routes exist here. `/audit/facets` is registered before `/audit/:id`.
 */
export const auditRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/audit',
    {
      config: { requiredPermission: 'audit.view' },
      schema: {
        tags: ['audit'],
        summary: 'Read the audit trail for the acting scope, with filters',
        querystring: auditListQuery,
        response: { 200: auditListResponse },
      },
    },
    listAuditHandler,
  );

  app.get(
    '/audit/facets',
    {
      config: { requiredPermission: 'audit.view' },
      schema: {
        tags: ['audit'],
        summary: 'Distinct actions, record types and users present in a date window',
        querystring: auditFacetsQuery,
        response: { 200: auditFacetsResponse },
      },
    },
    auditFacetsHandler,
  );

  app.post(
    '/audit/export',
    {
      config: { requiredPermission: 'audit.export' },
      schema: {
        tags: ['audit'],
        summary: 'Export the filtered audit trail as CSV or Excel (confirmed, capped, audited)',
        body: auditExportBody,
      },
    },
    exportAuditHandler,
  );

  app.get(
    '/audit/:id',
    {
      config: { requiredPermission: 'audit.view' },
      schema: {
        tags: ['audit'],
        summary: 'One audit entry with its field-level before/after diff',
        params: auditIdParams,
        response: { 200: auditDetailResponse },
      },
    },
    auditDetailHandler,
  );
};
