import { createGodownBody, godownDetail, godownIdParams, godownStatusBody, godownView, listGodownsQuery, paginated, updateGodownBody } from '@books/shared';
import { z } from 'zod';

import * as controller from './inventory.godowns.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Godowns (T-1203 D1), under `/api/v1/inventory/godowns`. Every `requiredPermission` is written
 * out literally at its call site so T-0207's `onRoute` enumeration sees a real declaration per
 * route (fail-closed). The status route is `inventory.delete` (the masters status pattern);
 * `make-default` is `inventory.edit`. No route takes a company id from the client.
 */
export const inventoryGodownsRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['inventory'];
  const preValidation = controller.companyGuard;

  app.get(
    '/inventory/godowns',
    { config: { requiredPermission: 'inventory.view' }, preValidation, schema: { tags, querystring: listGodownsQuery, response: { 200: paginated(godownView) } } },
    controller.list,
  );
  app.get(
    '/inventory/godowns/:id',
    { config: { requiredPermission: 'inventory.view' }, preValidation, schema: { tags, params: godownIdParams, response: { 200: godownDetail } } },
    controller.get,
  );
  app.post(
    '/inventory/godowns',
    { config: { requiredPermission: 'inventory.create' }, preValidation, schema: { tags, body: createGodownBody, response: { 201: godownView } } },
    controller.create,
  );
  app.patch(
    '/inventory/godowns/:id',
    { config: { requiredPermission: 'inventory.edit' }, preValidation, schema: { tags, params: godownIdParams, body: updateGodownBody, response: { 200: godownView } } },
    controller.update,
  );
  app.patch(
    '/inventory/godowns/:id/status',
    { config: { requiredPermission: 'inventory.delete' }, preValidation, schema: { tags, params: godownIdParams, body: godownStatusBody, response: { 200: godownView } } },
    controller.setStatus,
  );
  app.post(
    '/inventory/godowns/:id/make-default',
    {
      config: { requiredPermission: 'inventory.edit' },
      preValidation,
      schema: { tags, params: godownIdParams, body: z.object({}).strict().optional(), response: { 200: godownView } },
    },
    controller.makeDefault,
  );
};
