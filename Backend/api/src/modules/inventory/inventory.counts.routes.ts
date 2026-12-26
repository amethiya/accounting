import {
  paginated,
  recordIdParams,
  stockCountBody,
  stockCountDetail,
  stockCountItemsBody,
  stockCountLinesBody,
  stockCountListQuery,
  stockCountScanBody,
  stockCountScanResult,
  stockCountView,
  versionBody,
  type StockCountBody,
  type StockCountItemsBody,
  type StockCountLinesBody,
  type StockCountListQuery,
  type StockCountScanBody,
  type VersionBody,
} from '@books/shared';

import * as counts from './inventory.counts.service.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';
import { HTTP_STATUS } from '../../common/http.js';
import { action, companyGuard, featureGuard } from '../../common/module-kit.js';

type Id = { id: string };

/** Counting sheets, under `/api/v1/inventory/counts`. Finishing one makes a draft adjustment, so it needs the same key as making one. */
export const inventoryCountsRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['inventory'];
  const preValidation = companyGuard;
  const edit = { requiredPermission: 'inventory.edit' } as const;
  const response = { 200: stockCountDetail };

  app.get(
    '/inventory/counts',
    { config: { requiredPermission: 'inventory.view' }, preValidation, schema: { tags, querystring: stockCountListQuery, response: { 200: paginated(stockCountView) } } },
    action<unknown, StockCountListQuery>((ctx, { query }) => counts.list(ctx, query)),
  );
  app.post(
    '/inventory/counts',
    { config: { requiredPermission: 'inventory.create' }, preValidation, schema: { tags, body: stockCountBody, response: { 201: stockCountDetail } } },
    action<unknown, unknown, StockCountBody>((ctx, { body }) => counts.create(ctx, body), HTTP_STATUS.CREATED),
  );
  app.get(
    '/inventory/counts/:id',
    { config: { requiredPermission: 'inventory.view' }, preValidation, schema: { tags, params: recordIdParams, response } },
    action<Id>((ctx, { params }) => counts.get(ctx, params.id)),
  );
  app.patch(
    '/inventory/counts/:id/lines',
    { config: edit, preValidation, schema: { tags, params: recordIdParams, body: stockCountLinesBody, response } },
    action<Id, unknown, StockCountLinesBody>((ctx, { params, body }) => counts.saveLines(ctx, params.id, body)),
  );
  app.post(
    '/inventory/counts/:id/items',
    { config: edit, preValidation, schema: { tags, params: recordIdParams, body: stockCountItemsBody, response } },
    action<Id, unknown, StockCountItemsBody>((ctx, { params, body }) => counts.addItems(ctx, params.id, body)),
  );
  app.post(
    '/inventory/counts/:id/scan',
    { config: edit, preValidation: featureGuard('barcodes'), schema: { tags, params: recordIdParams, body: stockCountScanBody, response: { 200: stockCountScanResult } } },
    action<Id, unknown, StockCountScanBody>((ctx, { params, body }) => counts.scan(ctx, params.id, body.code)),
  );
  app.post(
    '/inventory/counts/:id/finish',
    { config: { requiredPermission: 'inventory.create' }, preValidation, schema: { tags, params: recordIdParams, body: versionBody, response } },
    action<Id, unknown, VersionBody>((ctx, { params, body }) => counts.finish(ctx, params.id, body.version)),
  );
  app.post(
    '/inventory/counts/:id/discard',
    { config: edit, preValidation, schema: { tags, params: recordIdParams, body: versionBody, response } },
    action<Id, unknown, VersionBody>((ctx, { params, body }) => counts.discard(ctx, params.id, body.version)),
  );
};
