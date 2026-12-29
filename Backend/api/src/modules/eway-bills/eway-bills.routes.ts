import {
  ewayBillBody,
  ewayBillDetail,
  ewayBillFileQuery,
  ewayBillListQuery,
  ewayBillListResponse,
  ewayBillNumberBody,
  ewayPlaceBody,
  ewayPlaceUpdateBody,
  ewaySettingsBody,
  ewaySetup,
  ewayTransporterBody,
  ewayTransporterUpdateBody,
  ewayVehicleBody,
  governmentCancelBody,
  recordIdParams as params,
  type EwayBillBody,
  type EwayBillFileQuery,
  type EwayBillListQuery,
  type EwayBillNumberBody,
  type EwayPlaceUpdateBody,
  type EwaySettingsBody,
  type EwayTransporterUpdateBody,
  type EwayVehicleBody,
  type GovernmentCancelBody,
} from '@books/shared';

import * as service from './eway-bills.service.js';
import { HTTP_STATUS, type FastifyPluginAsyncZod } from '../../common/http.js';
import { action, companyGuard as preValidation, moduleCtx } from '../../common/module-kit.js';

/** T-6706: e-way bill details and the bulk-upload file, under `/api/v1/gst/eway-bills`. */
export const ewayBillsRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['gst'];
  const base = '/gst/eway-bills';
  const view = { requiredPermission: 'ewaybill.view' } as const;
  const create = { requiredPermission: 'ewaybill.create' } as const;
  const edit = { requiredPermission: 'ewaybill.edit' } as const;
  type P = { id: string };

  app.get(base, { config: view, preValidation, schema: { tags, querystring: ewayBillListQuery, response: { 200: ewayBillListResponse } } }, action<unknown, EwayBillListQuery>((ctx, { query }) => service.list(ctx, query)));
  app.get(`${base}/setup`, { config: view, preValidation, schema: { tags, response: { 200: ewaySetup } } }, action((ctx) => service.setup(ctx)));
  app.put(`${base}/settings`, { config: edit, preValidation, schema: { tags, body: ewaySettingsBody, response: { 200: ewaySetup } } }, action<unknown, unknown, EwaySettingsBody>((ctx, { body }) => service.saveSettings(ctx, body)));
  app.post(`${base}/places`, { config: create, preValidation, schema: { tags, body: ewayPlaceBody, response: { 201: ewaySetup } } }, action<unknown, unknown, Omit<EwayPlaceUpdateBody, 'version'>>((ctx, { body }) => service.savePlace(ctx, null, body), HTTP_STATUS.CREATED));
  app.put(`${base}/places/:id`, { config: edit, preValidation, schema: { tags, params, body: ewayPlaceUpdateBody, response: { 200: ewaySetup } } }, action<P, unknown, EwayPlaceUpdateBody>((ctx, { params: p, body }) => service.savePlace(ctx, p.id, body)));
  app.post(`${base}/transporters`, { config: create, preValidation, schema: { tags, body: ewayTransporterBody, response: { 201: ewaySetup } } }, action<unknown, unknown, Omit<EwayTransporterUpdateBody, 'version'>>((ctx, { body }) => service.saveTransporter(ctx, null, body), HTTP_STATUS.CREATED));
  app.put(`${base}/transporters/:id`, { config: edit, preValidation, schema: { tags, params, body: ewayTransporterUpdateBody, response: { 200: ewaySetup } } }, action<P, unknown, EwayTransporterUpdateBody>((ctx, { params: p, body }) => service.saveTransporter(ctx, p.id, body)));

  app.get(`${base}/documents/:id`, { config: view, preValidation, schema: { tags, params, response: { 200: ewayBillDetail } } }, action<P>((ctx, { params: p }) => service.detail(ctx, p.id)));
  app.put(`${base}/documents/:id`, { config: edit, preValidation, schema: { tags, params, body: ewayBillBody, response: { 200: ewayBillDetail } } }, action<P, unknown, EwayBillBody>((ctx, { params: p, body }) => service.save(ctx, p.id, body)));
  app.post(`${base}/documents/:id/number`, { config: edit, preValidation, schema: { tags, params, body: ewayBillNumberBody, response: { 200: ewayBillDetail } } }, action<P, unknown, EwayBillNumberBody>((ctx, { params: p, body }) => service.saveNumber(ctx, p.id, body)));
  app.post(`${base}/documents/:id/cancel`, { config: { requiredPermission: 'ewaybill.delete' }, preValidation, schema: { tags, params, body: governmentCancelBody, response: { 200: ewayBillDetail } } }, action<P, unknown, GovernmentCancelBody>((ctx, { params: p, body }) => service.cancel(ctx, p.id, body)));
  app.post(`${base}/documents/:id/generate`, { config: edit, preValidation, schema: { tags, params, response: { 200: ewayBillDetail } } }, action<P>((ctx, { params: p }) => service.generate(ctx, p.id)));
  app.post(`${base}/documents/:id/vehicle`, { config: edit, preValidation, schema: { tags, params, body: ewayVehicleBody, response: { 200: ewayBillDetail } } }, action<P, unknown, EwayVehicleBody>((ctx, { params: p, body }) => service.changeVehicle(ctx, p.id, body)));

  // No response schema: the body is a file.
  app.get(`${base}/file`, { config: { requiredPermission: 'ewaybill.export' }, preValidation, schema: { tags, querystring: ewayBillFileQuery } }, async (request, reply) => {
    const file = await service.makeFile(await moduleCtx(request), (request.query as EwayBillFileQuery).ids);
    return reply
      .status(HTTP_STATUS.OK)
      .header('Content-Type', 'application/json; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="${file.filename}"`)
      .header('Cache-Control', 'no-store')
      .header('Access-Control-Expose-Headers', 'Content-Disposition')
      .send(file.body);
  });
};
