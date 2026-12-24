import type { AssetBody, AssetCategoryBody, AssetCategoryUpdateBody, AssetDisposeBody, AssetListQuery, AssetUpdateBody, DepreciationRunBody, ReasonBody, TaxOpeningBody } from '@books/shared';

import * as service from './fixed-assets.service.js';
import { HTTP_STATUS } from '../../common/http.js';
import { action, featureGuard } from '../../common/module-kit.js';

/** HTTP translation for fixed assets. No business rule lives here. */
interface Id {
  id: string;
}
export const guard = featureGuard('fixed_assets');

export const summary = action((ctx) => service.summary(ctx));
export const templates = action((ctx) => service.templates(ctx));
export const listCategories = action((ctx) => service.listCategories(ctx));
export const createCategory = action<unknown, unknown, AssetCategoryBody>((ctx, { body }) => service.createCategory(ctx, body), HTTP_STATUS.CREATED);
export const updateCategory = action<Id, unknown, AssetCategoryUpdateBody>((ctx, { params, body }) => service.updateCategory(ctx, params.id, body));
export const listAssets = action<unknown, AssetListQuery>((ctx, { query }) => service.listAssets(ctx, query));
export const getAsset = action<Id>((ctx, { params }) => service.getAsset(ctx, params.id));
export const createAsset = action<unknown, unknown, AssetBody>((ctx, { body }) => service.createAsset(ctx, body), HTTP_STATUS.CREATED);
export const updateAsset = action<Id, unknown, AssetUpdateBody>((ctx, { params, body }) => service.updateAsset(ctx, params.id, body));
export const dispose = action<Id, unknown, AssetDisposeBody>((ctx, { params, body }) => service.dispose(ctx, params.id, body));
export const undoDisposal = action<Id, unknown, ReasonBody>((ctx, { params, body }) => service.undoDisposal(ctx, params.id, body));
export const preview = action<unknown, { to: string }>((ctx, { query }) => service.preview(ctx, query.to));
export const listRuns = action((ctx) => service.listRuns(ctx));
export const postRun = action<unknown, unknown, DepreciationRunBody>((ctx, { body }) => service.postRun(ctx, body), HTTP_STATUS.CREATED);
export const undoRun = action<Id, unknown, ReasonBody>((ctx, { params, body }) => service.undoRun(ctx, params.id, body));
export const taxBlocks = action<unknown, { fyStart?: string }>((ctx, { query }) => service.taxBlocks(ctx, query.fyStart));
export const setTaxOpening = action<unknown, unknown, TaxOpeningBody>((ctx, { body }) => service.setTaxOpening(ctx, body));
