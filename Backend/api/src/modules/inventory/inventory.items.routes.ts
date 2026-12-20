import { createItemBody, itemResponse, updateItemBody } from '@books/shared';

import * as controller from './inventory.items.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';
import { idParams } from '../masters/masters.schema.js';

/**
 * T-1209: goods items for a stock keeper, under `/inventory/items`. One key per
 * route (HANDOFF §5.2): `inventory.create` / `inventory.edit`. Rates are hidden
 * from and refused from callers without the value permissions (masters.items.controller).
 * `itemType` is not accepted: these routes only ever make or edit goods.
 */
export const inventoryItemsRoutes: FastifyPluginAsyncZod = async (app) => {
  app.post(
    '/inventory/items',
    {
      config: { requiredPermission: 'inventory.create' },
      preValidation: controller.companyGuard,
      schema: { tags: ['inventory'], body: createItemBody.omit({ itemType: true }), response: { 201: itemResponse } },
    },
    controller.createItem,
  );

  app.patch(
    '/inventory/items/:id',
    {
      config: { requiredPermission: 'inventory.edit' },
      preValidation: controller.companyGuard,
      schema: { tags: ['inventory'], params: idParams, body: updateItemBody.omit({ itemType: true }), response: { 200: itemResponse } },
    },
    controller.updateItem,
  );
};
