import {
  barcodeLookup,
  barcodeLookupQuery,
  barcodeNumbers,
  barcodeNumbersBody,
  barcodeSettings,
  barcodeSettingsBody,
  type BarcodeLookupQuery,
  type BarcodeNumbersBody,
  type BarcodeSettingsBody,
} from '@books/shared';

import * as barcodes from './inventory.barcodes.service.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';
import { action, featureGuard } from '../../common/module-kit.js';

/** Barcodes, under `/api/v1/inventory/barcodes`. Whoever can pick an item on a bill can scan it, so the lookup asks for no more than that. */
export const inventoryBarcodesRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['inventory'];
  const preValidation = featureGuard('barcodes');

  app.get(
    '/inventory/barcodes/lookup',
    { config: { requiredPermission: 'masters.view' }, preValidation, schema: { tags, querystring: barcodeLookupQuery, response: { 200: barcodeLookup } } },
    action<unknown, BarcodeLookupQuery>((ctx, { query }) => barcodes.lookup(ctx, query.code)),
  );
  app.get(
    '/inventory/barcodes/settings',
    { config: { requiredPermission: 'inventory.view' }, preValidation, schema: { tags, response: { 200: barcodeSettings } } },
    action((ctx) => barcodes.getSettings(ctx)),
  );
  app.put(
    '/inventory/barcodes/settings',
    { config: { requiredPermission: 'inventory.edit' }, preValidation, schema: { tags, body: barcodeSettingsBody, response: { 200: barcodeSettings } } },
    action<unknown, unknown, BarcodeSettingsBody>((ctx, { body }) => barcodes.saveSettings(ctx, body)),
  );
  app.post(
    '/inventory/barcodes/numbers',
    { config: { requiredPermission: 'inventory.edit' }, preValidation, schema: { tags, body: barcodeNumbersBody, response: { 200: barcodeNumbers } } },
    action<unknown, unknown, BarcodeNumbersBody>((ctx, { body }) => barcodes.giveNumbers(ctx, body)),
  );
};
