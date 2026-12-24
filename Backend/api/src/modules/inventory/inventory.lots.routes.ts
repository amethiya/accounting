import {
  assignLotsBody,
  lotChoices,
  lotChoicesQuery,
  lotDetail,
  lotListQuery,
  lotSummary,
  lotSummaryQuery,
  lotUpdateBody,
  lotView,
  paginated,
  recordIdParams,
  withoutLotList,
  type AssignLotsBody,
  type LotChoicesQuery,
  type LotListQuery,
  type LotUpdateBody,
} from '@books/shared';

import * as lots from './inventory.lots.service.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';
import { action, featureGuard } from '../../common/module-kit.js';

/** Batches and serial numbers, under `/api/v1/inventory/lots`. Only for companies that switched the feature on. */
export const inventoryLotsRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['inventory'];
  const preValidation = featureGuard('stock_batches');
  const view = { requiredPermission: 'inventory.view' } as const;
  const edit = { requiredPermission: 'inventory.edit' } as const;

  app.get(
    '/inventory/lots',
    { config: view, preValidation, schema: { tags, querystring: lotListQuery, response: { 200: paginated(lotView) } } },
    action<unknown, LotListQuery>((ctx, { query }) => lots.listLots(ctx, query)),
  );
  app.get(
    '/inventory/lots/summary',
    { config: view, preValidation, schema: { tags, querystring: lotSummaryQuery, response: { 200: lotSummary } } },
    action<unknown, { days: number }>((ctx, { query }) => lots.lotSummary(ctx, query.days)),
  );
  app.get(
    '/inventory/lots/choices',
    { config: view, preValidation, schema: { tags, querystring: lotChoicesQuery, response: { 200: lotChoices } } },
    action<unknown, LotChoicesQuery>((ctx, { query }) => lots.lotChoices(ctx, query)),
  );
  app.get(
    '/inventory/lots/without',
    { config: view, preValidation, schema: { tags, response: { 200: withoutLotList } } },
    action((ctx) => lots.withoutLotList(ctx)),
  );
  app.post(
    '/inventory/lots/assign',
    { config: edit, preValidation, schema: { tags, body: assignLotsBody, response: { 200: lotChoices } } },
    action<unknown, unknown, AssignLotsBody>((ctx, { body }) => lots.assignLots(ctx, body)),
  );
  app.get(
    '/inventory/lots/:id',
    { config: view, preValidation, schema: { tags, params: recordIdParams, response: { 200: lotDetail } } },
    action<{ id: string }>((ctx, { params }) => lots.lotDetail(ctx, params.id)),
  );
  app.patch(
    '/inventory/lots/:id',
    { config: edit, preValidation, schema: { tags, params: recordIdParams, body: lotUpdateBody, response: { 200: lotDetail } } },
    action<{ id: string }, unknown, LotUpdateBody>((ctx, { params, body }) => lots.updateLot(ctx, params.id, body)),
  );
};
