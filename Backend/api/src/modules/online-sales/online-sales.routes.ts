import { onlineShopIdParams, onlineShopsResponse, onlineShopView, updateOnlineShopBody, type UpdateOnlineShopBody } from '@books/shared';

import * as service from './online-sales.service.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';
import { action } from '../../common/module-kit.js';

/** K15: the online shops a company sells on, under `/api/v1/online-sales`. Their files come in through `/imports/books`. */
export const onlineSalesRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['online-sales'];
  app.get('/online-sales/shops', { config: { requiredPermission: 'sales.view' }, schema: { tags, response: { 200: onlineShopsResponse } } }, action((ctx) => service.listShops(ctx)));
  app.patch(
    '/online-sales/shops/:id',
    { config: { requiredPermission: 'sales.edit' }, schema: { tags, params: onlineShopIdParams, body: updateOnlineShopBody, response: { 200: onlineShopView } } },
    action<{ id: string }, unknown, UpdateOnlineShopBody>((ctx, { params, body }) => service.updateShop(ctx, params.id, body)),
  );
};
