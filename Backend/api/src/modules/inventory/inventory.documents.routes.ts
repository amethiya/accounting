import {
  adjustmentResult,
  createAdjustmentBody,
  createTransferBody,
  inventoryDocPage,
  inventoryDocParams,
  inventoryExpectedVersionBody,
  listInventoryDocsQuery,
  adjustmentDetail,
  transferDetail,
  transferResult,
  updateAdjustmentBody,
  updateTransferBody,
  voidDocumentBody,
} from '@books/shared';
import { z } from 'zod';

import * as controller from './inventory.documents.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Stock transfers and stock adjustments (T-1204), under `/api/v1/inventory`. Every
 * `requiredPermission` is written out literally at the call site so T-0207's `onRoute`
 * enumeration sees a real declaration per route. `POST` with `post: true` also checks
 * `inventory.approve` in the controller (D5). No route takes a company id from the client.
 */
export const inventoryDocumentsRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['inventory'];
  const preValidation = controller.companyGuard;
  const discardResult = z.object({ transfer: transferDetail });
  const discardAdjustmentResult = z.object({ adjustment: adjustmentDetail });

  // ---------------------------------------------------------- transfers

  app.get(
    '/inventory/transfers',
    {
      config: { requiredPermission: 'inventory.view' },
      preValidation,
      schema: { tags, querystring: listInventoryDocsQuery, response: { 200: inventoryDocPage } },
    },
    controller.listTransfers,
  );
  app.get(
    '/inventory/transfers/:id',
    { config: { requiredPermission: 'inventory.view' }, preValidation, schema: { tags, params: inventoryDocParams, response: { 200: transferDetail } } },
    controller.getTransfer,
  );
  app.post(
    '/inventory/transfers',
    { config: { requiredPermission: 'inventory.create' }, preValidation, schema: { tags, body: createTransferBody, response: { 201: transferResult } } },
    controller.createTransfer,
  );
  app.put(
    '/inventory/transfers/:id',
    {
      config: { requiredPermission: 'inventory.edit' },
      preValidation,
      schema: { tags, params: inventoryDocParams, body: updateTransferBody, response: { 200: transferResult } },
    },
    controller.updateTransfer,
  );
  app.post(
    '/inventory/transfers/:id/post',
    {
      config: { requiredPermission: 'inventory.approve' },
      preValidation,
      schema: { tags, params: inventoryDocParams, body: inventoryExpectedVersionBody, response: { 200: transferResult } },
    },
    controller.postTransfer,
  );
  app.post(
    '/inventory/transfers/:id/discard',
    {
      config: { requiredPermission: 'inventory.edit' },
      preValidation,
      schema: { tags, params: inventoryDocParams, body: inventoryExpectedVersionBody, response: { 200: discardResult } },
    },
    controller.discardTransfer,
  );
  app.post(
    '/inventory/transfers/:id/void',
    {
      config: { requiredPermission: 'inventory.delete' },
      preValidation,
      schema: { tags, params: inventoryDocParams, body: voidDocumentBody, response: { 200: transferResult } },
    },
    controller.voidTransfer,
  );

  // -------------------------------------------------------- adjustments

  app.get(
    '/inventory/adjustments',
    {
      config: { requiredPermission: 'inventory.view' },
      preValidation,
      schema: { tags, querystring: listInventoryDocsQuery, response: { 200: inventoryDocPage } },
    },
    controller.listAdjustments,
  );
  app.get(
    '/inventory/adjustments/:id',
    { config: { requiredPermission: 'inventory.view' }, preValidation, schema: { tags, params: inventoryDocParams, response: { 200: adjustmentDetail } } },
    controller.getAdjustment,
  );
  app.post(
    '/inventory/adjustments',
    {
      config: { requiredPermission: 'inventory.create' },
      preValidation,
      schema: { tags, body: createAdjustmentBody, response: { 201: adjustmentResult } },
    },
    controller.createAdjustment,
  );
  app.put(
    '/inventory/adjustments/:id',
    {
      config: { requiredPermission: 'inventory.edit' },
      preValidation,
      schema: { tags, params: inventoryDocParams, body: updateAdjustmentBody, response: { 200: adjustmentResult } },
    },
    controller.updateAdjustment,
  );
  app.post(
    '/inventory/adjustments/:id/post',
    {
      config: { requiredPermission: 'inventory.approve' },
      preValidation,
      schema: { tags, params: inventoryDocParams, body: inventoryExpectedVersionBody, response: { 200: adjustmentResult } },
    },
    controller.postAdjustment,
  );
  app.post(
    '/inventory/adjustments/:id/discard',
    {
      config: { requiredPermission: 'inventory.edit' },
      preValidation,
      schema: { tags, params: inventoryDocParams, body: inventoryExpectedVersionBody, response: { 200: discardAdjustmentResult } },
    },
    controller.discardAdjustment,
  );
  app.post(
    '/inventory/adjustments/:id/void',
    {
      config: { requiredPermission: 'inventory.delete' },
      preValidation,
      schema: { tags, params: inventoryDocParams, body: voidDocumentBody, response: { 200: adjustmentResult } },
    },
    controller.voidAdjustment,
  );
};
