import {
  assetCategoryView,
  assetDetail,
  assetSummary,
  assetTemplateView,
  assetView,
  depreciationPreview,
  depreciationRunView,
  paginated,
  taxBlockReport,
} from '@books/shared';
import type { AssetBody, AssetCategoryBody, AssetCategoryUpdateBody, AssetDisposeBody, AssetListQuery, AssetUpdateBody, DepreciationRunBody, ReasonBody, TaxOpeningBody } from '@books/shared';
import { z } from 'zod';

import { moduleGet, moduleSend } from './module-client.js';

const listOf = <T extends z.ZodTypeAny>(item: T) => z.object({ data: z.array(item) });
const base = '/fixed-assets';

export const getAssetSummary = (signal?: AbortSignal) => moduleGet(`${base}/summary`, assetSummary, {}, signal);
export const listAssetTemplates = (signal?: AbortSignal) => moduleGet(`${base}/category-templates`, listOf(assetTemplateView), {}, signal);
export const listAssetCategories = (signal?: AbortSignal) => moduleGet(`${base}/categories`, listOf(assetCategoryView), {}, signal);
export const createAssetCategory = (body: AssetCategoryBody) => moduleSend('POST', `${base}/categories`, assetCategoryView, body);
export const updateAssetCategory = (id: string, body: AssetCategoryUpdateBody) => moduleSend('PUT', `${base}/categories/${id}`, assetCategoryView, body);

export const listAssets = (query: Partial<AssetListQuery>, signal?: AbortSignal) => moduleGet(`${base}/assets`, paginated(assetView), query, signal);
export const getAsset = (id: string, signal?: AbortSignal) => moduleGet(`${base}/assets/${id}`, assetDetail, {}, signal);
export const createAsset = (body: AssetBody) => moduleSend('POST', `${base}/assets`, assetDetail, body);
export const updateAsset = (id: string, body: AssetUpdateBody) => moduleSend('PUT', `${base}/assets/${id}`, assetDetail, body);
export const disposeAsset = (id: string, body: AssetDisposeBody) => moduleSend('POST', `${base}/assets/${id}/dispose`, assetDetail, body);
export const undoAssetDisposal = (id: string, body: ReasonBody) => moduleSend('POST', `${base}/assets/${id}/undo-disposal`, assetDetail, body);

export const previewDepreciation = (to: string, signal?: AbortSignal) => moduleGet(`${base}/depreciation/preview`, depreciationPreview, { to }, signal);
export const listDepreciationRuns = (signal?: AbortSignal) => moduleGet(`${base}/depreciation/runs`, listOf(depreciationRunView), {}, signal);
export const postDepreciation = (body: DepreciationRunBody) => moduleSend('POST', `${base}/depreciation/runs`, depreciationRunView, body);
export const undoDepreciation = (id: string, body: ReasonBody) => moduleSend('POST', `${base}/depreciation/runs/${id}/undo`, depreciationRunView, body);

export const getTaxBlocks = (fyStart: string | undefined, signal?: AbortSignal) => moduleGet(`${base}/tax-blocks`, taxBlockReport, { fyStart }, signal);
export const setTaxOpening = (body: TaxOpeningBody) => moduleSend('PUT', `${base}/tax-blocks/opening`, taxBlockReport, body);
