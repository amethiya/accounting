import {
  assetBody,
  assetCategoryBody,
  assetCategoryUpdateBody,
  assetCategoryView,
  assetDetail,
  assetDisposeBody,
  assetListQuery,
  assetSummary,
  assetTemplateView,
  assetUpdateBody,
  assetView,
  depreciationPreview,
  depreciationPreviewQuery,
  depreciationRunBody,
  depreciationRunView,
  paginated,
  reasonBody,
  recordIdParams,
  taxBlockQuery,
  taxBlockReport,
  taxOpeningBody,
} from '@books/shared';
import { z } from 'zod';

import * as controller from './fixed-assets.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/** Fixed assets, under `/api/v1/fixed-assets`. Every route needs the company switch and names its permission literally. */
export const fixedAssetsRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['fixed-assets'];
  const preValidation = controller.guard;
  const params = recordIdParams;

  app.get('/fixed-assets/summary', { config: { requiredPermission: 'fixedassets.view' }, preValidation, schema: { tags, response: { 200: assetSummary } } }, controller.summary);
  app.get('/fixed-assets/category-templates', { config: { requiredPermission: 'fixedassets.view' }, preValidation, schema: { tags, response: { 200: z.object({ data: z.array(assetTemplateView) }) } } }, controller.templates);
  app.get('/fixed-assets/categories', { config: { requiredPermission: 'fixedassets.view' }, preValidation, schema: { tags, response: { 200: z.object({ data: z.array(assetCategoryView) }) } } }, controller.listCategories);
  app.post('/fixed-assets/categories', { config: { requiredPermission: 'fixedassets.create' }, preValidation, schema: { tags, body: assetCategoryBody, response: { 201: assetCategoryView } } }, controller.createCategory);
  app.put('/fixed-assets/categories/:id', { config: { requiredPermission: 'fixedassets.edit' }, preValidation, schema: { tags, params, body: assetCategoryUpdateBody, response: { 200: assetCategoryView } } }, controller.updateCategory);

  app.get('/fixed-assets/assets', { config: { requiredPermission: 'fixedassets.view' }, preValidation, schema: { tags, querystring: assetListQuery, response: { 200: paginated(assetView) } } }, controller.listAssets);
  app.post('/fixed-assets/assets', { config: { requiredPermission: 'fixedassets.create' }, preValidation, schema: { tags, body: assetBody, response: { 201: assetDetail } } }, controller.createAsset);
  app.get('/fixed-assets/assets/:id', { config: { requiredPermission: 'fixedassets.view' }, preValidation, schema: { tags, params, response: { 200: assetDetail } } }, controller.getAsset);
  app.put('/fixed-assets/assets/:id', { config: { requiredPermission: 'fixedassets.edit' }, preValidation, schema: { tags, params, body: assetUpdateBody, response: { 200: assetDetail } } }, controller.updateAsset);
  app.post('/fixed-assets/assets/:id/dispose', { config: { requiredPermission: 'fixedassets.approve' }, preValidation, schema: { tags, params, body: assetDisposeBody, response: { 200: assetDetail } } }, controller.dispose);
  app.post('/fixed-assets/assets/:id/undo-disposal', { config: { requiredPermission: 'fixedassets.delete' }, preValidation, schema: { tags, params, body: reasonBody, response: { 200: assetDetail } } }, controller.undoDisposal);

  app.get('/fixed-assets/depreciation/preview', { config: { requiredPermission: 'fixedassets.view' }, preValidation, schema: { tags, querystring: depreciationPreviewQuery, response: { 200: depreciationPreview } } }, controller.preview);
  app.get('/fixed-assets/depreciation/runs', { config: { requiredPermission: 'fixedassets.view' }, preValidation, schema: { tags, response: { 200: z.object({ data: z.array(depreciationRunView) }) } } }, controller.listRuns);
  app.post('/fixed-assets/depreciation/runs', { config: { requiredPermission: 'fixedassets.approve' }, preValidation, schema: { tags, body: depreciationRunBody, response: { 201: depreciationRunView } } }, controller.postRun);
  app.post('/fixed-assets/depreciation/runs/:id/undo', { config: { requiredPermission: 'fixedassets.delete' }, preValidation, schema: { tags, params, body: reasonBody, response: { 200: depreciationRunView } } }, controller.undoRun);

  app.get('/fixed-assets/tax-blocks', { config: { requiredPermission: 'fixedassets.view' }, preValidation, schema: { tags, querystring: taxBlockQuery, response: { 200: taxBlockReport } } }, controller.taxBlocks);
  app.put('/fixed-assets/tax-blocks/opening', { config: { requiredPermission: 'fixedassets.edit' }, preValidation, schema: { tags, body: taxOpeningBody, response: { 200: taxBlockReport } } }, controller.setTaxOpening);
};
