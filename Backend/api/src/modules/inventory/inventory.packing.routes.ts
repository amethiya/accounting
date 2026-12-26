import {
  packingListQuery,
  packingSetup,
  packingSetupBody,
  packingUsage,
  packingUsageQuery,
  paginated,
  recordIdParams,
  type PackingSetupBody,
  type PackingUsageQuery,
  type RecordListQuery,
} from '@books/shared';

import * as packing from './inventory.packing.service.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';
import { action, featureGuard } from '../../common/module-kit.js';

/** Packing material, under `/api/v1/inventory/packing`. Only for companies that switched the feature on. */
export const inventoryPackingRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['inventory'];
  const preValidation = featureGuard('packing_material');
  const view = { requiredPermission: 'inventory.view' } as const;

  app.get(
    '/inventory/packing',
    { config: view, preValidation, schema: { tags, querystring: packingListQuery, response: { 200: paginated(packingSetup) } } },
    action<unknown, RecordListQuery>((ctx, { query }) => packing.listSetups(ctx, query)),
  );
  app.get(
    '/inventory/packing/usage',
    { config: view, preValidation, schema: { tags, querystring: packingUsageQuery, response: { 200: packingUsage } } },
    action<unknown, PackingUsageQuery>((ctx, { query }) => packing.usage(ctx, query)),
  );
  app.get(
    '/inventory/packing/items/:id',
    { config: view, preValidation, schema: { tags, params: recordIdParams, response: { 200: packingSetup } } },
    action<{ id: string }>((ctx, { params }) => packing.getSetup(ctx, params.id)),
  );
  app.put(
    '/inventory/packing/items/:id',
    { config: { requiredPermission: 'inventory.edit' }, preValidation, schema: { tags, params: recordIdParams, body: packingSetupBody, response: { 200: packingSetup } } },
    action<{ id: string }, unknown, PackingSetupBody>((ctx, { params, body }) => packing.saveSetup(ctx, params.id, body)),
  );
};
