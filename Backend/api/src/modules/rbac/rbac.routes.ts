import { myPermissionsResponse } from '@books/shared';
import { z } from 'zod';

import * as controller from './rbac.controller.js';
import {
  assignmentParamsSchema,
  assignmentResponseSchema,
  assignRoleBodySchema,
  effectivePermissionsQuerySchema,
  effectivePermissionsResponseSchema,
  permissionResponseSchema,
  roleParamsSchema,
  roleResponseSchema,
  roleWithPermissionsResponseSchema,
  updateRolePermissionsBodySchema,
  userParamsSchema,
} from './rbac.schema.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Registered by app.ts under `${API_PREFIX}` directly (no extra `/rbac`
 * segment) — every path below is its full route, e.g.
 * `${API_PREFIX}/users/:userId/effective-permissions`. Every route here
 * declares a `requiredPermission`; rbac.plugin.ts denies anything that
 * doesn't (HANDOFF §5.4). None of these routes are public.
 */
export const rbacRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/permissions',
    {
      config: { requiredPermission: 'roles.view' },
      schema: { tags: ['rbac'], response: { 200: z.array(permissionResponseSchema) } },
    },
    controller.listPermissions,
  );

  app.get(
    '/roles',
    {
      config: { requiredPermission: 'roles.view' },
      schema: { tags: ['rbac'], response: { 200: z.array(roleResponseSchema) } },
    },
    controller.listRoles,
  );

  app.get(
    '/roles/:roleId',
    {
      config: { requiredPermission: 'roles.view' },
      schema: { tags: ['rbac'], params: roleParamsSchema, response: { 200: roleWithPermissionsResponseSchema } },
    },
    controller.getRole,
  );

  app.put(
    '/roles/:roleId/permissions',
    {
      config: { requiredPermission: 'roles.edit' },
      schema: {
        tags: ['rbac'],
        params: roleParamsSchema,
        body: updateRolePermissionsBodySchema,
        response: { 200: roleWithPermissionsResponseSchema },
      },
    },
    controller.updateRolePermissions,
  );

  app.post(
    '/users/:userId/role-assignments',
    {
      config: { requiredPermission: 'roles.edit' },
      schema: {
        tags: ['rbac'],
        params: userParamsSchema,
        body: assignRoleBodySchema,
        response: { 201: assignmentResponseSchema },
      },
    },
    controller.assignRole,
  );

  app.delete(
    '/users/:userId/role-assignments/:assignmentId',
    {
      config: { requiredPermission: 'roles.edit' },
      schema: { tags: ['rbac'], params: assignmentParamsSchema, response: { 204: z.void() } },
    },
    controller.revokeAssignment,
  );

  app.get(
    '/users/:userId/effective-permissions',
    {
      config: { requiredPermission: 'roles.view' },
      schema: {
        tags: ['rbac'],
        params: userParamsSchema,
        querystring: effectivePermissionsQuerySchema,
        response: { 200: effectivePermissionsResponseSchema },
      },
    },
    controller.getEffectivePermissions,
  );

  // Q-ROLE-06 A: `selfService` is allowed only for /auth/*, /events and /me/*.
  app.get(
    '/me/permissions',
    {
      config: { selfService: true },
      schema: {
        tags: ['rbac'],
        summary: 'The exact permission set this request would be checked against (and which assignment admitted it)',
        response: { 200: myPermissionsResponse },
      },
    },
    controller.getMyPermissions,
  );
};
