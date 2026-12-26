import {
  paginated,
  reasonBody,
  recordIdParams,
  yardBillBody,
  yardBillDetail,
  yardBillPreview,
  yardBillPreviewBody,
  yardBillQuery,
  yardBillView,
  yardChargeBody,
  yardChargeList,
  yardChargeUpdateBody,
  yardChargeView,
  yardLotBody,
  yardLotDetail,
  yardLotQuery,
  yardLotView,
  yardPartiesQuery,
  yardPartyList,
  yardRegister,
  yardRegisterQuery,
  yardSaleBody,
  yardSaleList,
  yardUnbilledQuery,
} from '@books/shared';

import * as controller from './market-yard.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/** Market yard, under `/api/v1/market-yard`. Every route needs the company switch and names its permission literally. */
export const marketYardRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['market-yard'];
  const preValidation = controller.guard;
  const params = recordIdParams;

  app.get('/market-yard/charges', { config: { requiredPermission: 'sales.view' }, preValidation, schema: { tags, response: { 200: yardChargeList } } }, controller.listCharges);
  app.post('/market-yard/charges', { config: { requiredPermission: 'sales.edit' }, preValidation, schema: { tags, body: yardChargeBody, response: { 201: yardChargeView } } }, controller.createCharge);
  app.put('/market-yard/charges/:id', { config: { requiredPermission: 'sales.edit' }, preValidation, schema: { tags, params, body: yardChargeUpdateBody, response: { 200: yardChargeView } } }, controller.updateCharge);
  app.get('/market-yard/lots', { config: { requiredPermission: 'sales.view' }, preValidation, schema: { tags, querystring: yardLotQuery, response: { 200: paginated(yardLotView) } } }, controller.listLots);
  app.post('/market-yard/lots', { config: { requiredPermission: 'sales.create' }, preValidation, schema: { tags, body: yardLotBody, response: { 201: yardLotDetail } } }, controller.createLot);
  app.get('/market-yard/lots/:id', { config: { requiredPermission: 'sales.view' }, preValidation, schema: { tags, params, response: { 200: yardLotDetail } } }, controller.getLot);
  app.post('/market-yard/lots/:id/void', { config: { requiredPermission: 'sales.delete' }, preValidation, schema: { tags, params, body: reasonBody, response: { 200: yardLotDetail } } }, controller.voidLot);
  app.post('/market-yard/lots/:id/sales', { config: { requiredPermission: 'sales.create' }, preValidation, schema: { tags, params, body: yardSaleBody, response: { 200: yardLotDetail } } }, controller.sell);
  app.post('/market-yard/sales/:id/void', { config: { requiredPermission: 'sales.delete' }, preValidation, schema: { tags, params, body: reasonBody, response: { 200: yardLotDetail } } }, controller.voidSale);
  app.get('/market-yard/unbilled', { config: { requiredPermission: 'sales.view' }, preValidation, schema: { tags, querystring: yardUnbilledQuery, response: { 200: yardSaleList } } }, controller.unbilled);
  app.get('/market-yard/parties', { config: { requiredPermission: 'sales.view' }, preValidation, schema: { tags, querystring: yardPartiesQuery, response: { 200: yardPartyList } } }, controller.parties);
  app.post('/market-yard/bills/preview', { config: { requiredPermission: 'sales.approve' }, preValidation, schema: { tags, body: yardBillPreviewBody, response: { 200: yardBillPreview } } }, controller.previewBill);
  app.post('/market-yard/bills', { config: { requiredPermission: 'sales.approve' }, preValidation, schema: { tags, body: yardBillBody, response: { 201: yardBillDetail } } }, controller.createBill);
  app.get('/market-yard/bills', { config: { requiredPermission: 'sales.view' }, preValidation, schema: { tags, querystring: yardBillQuery, response: { 200: paginated(yardBillView) } } }, controller.listBills);
  app.get('/market-yard/bills/:id', { config: { requiredPermission: 'sales.view' }, preValidation, schema: { tags, params, response: { 200: yardBillDetail } } }, controller.getBill);
  app.post('/market-yard/bills/:id/void', { config: { requiredPermission: 'sales.delete' }, preValidation, schema: { tags, params, body: reasonBody, response: { 200: yardBillDetail } } }, controller.voidBill);
  app.get('/market-yard/register', { config: { requiredPermission: 'sales.view' }, preValidation, schema: { tags, querystring: yardRegisterQuery, response: { 200: yardRegister } } }, controller.register);
};
