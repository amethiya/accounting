import type {
  ReasonBody,
  YardBillBody,
  YardBillPreviewBody,
  YardBillQuery,
  YardChargeBody,
  YardChargeUpdateBody,
  YardLotBody,
  YardLotQuery,
  YardRegisterQuery,
  YardSaleBody,
  YardSide,
  YardUnbilledQuery,
} from '@books/shared';

import * as service from './market-yard.service.js';
import { HTTP_STATUS } from '../../common/http.js';
import { action, featureGuard } from '../../common/module-kit.js';

/** HTTP translation for the market yard. No business rule lives here. */
interface Id {
  id: string;
}
export const guard = featureGuard('market_yard');

export const listCharges = action((ctx) => service.listCharges(ctx));
export const createCharge = action<unknown, unknown, YardChargeBody>((ctx, { body }) => service.createCharge(ctx, body), HTTP_STATUS.CREATED);
export const updateCharge = action<Id, unknown, YardChargeUpdateBody>((ctx, { params, body }) => service.updateCharge(ctx, params.id, body));
export const listLots = action<unknown, YardLotQuery>((ctx, { query }) => service.listLots(ctx, query));
export const getLot = action<Id>((ctx, { params }) => service.getLot(ctx, params.id));
export const createLot = action<unknown, unknown, YardLotBody>((ctx, { body }) => service.createLot(ctx, body), HTTP_STATUS.CREATED);
export const voidLot = action<Id, unknown, ReasonBody>((ctx, { params, body }) => service.voidLot(ctx, params.id, body));
export const sell = action<Id, unknown, YardSaleBody>((ctx, { params, body }) => service.sell(ctx, params.id, body));
export const voidSale = action<Id, unknown, ReasonBody>((ctx, { params, body }) => service.voidSale(ctx, params.id, body));
export const unbilled = action<unknown, YardUnbilledQuery>((ctx, { query }) => service.unbilled(ctx, query));
export const parties = action<unknown, { side: YardSide }>((ctx, { query }) => service.parties(ctx, query.side));
export const previewBill = action<unknown, unknown, YardBillPreviewBody>((ctx, { body }) => service.previewBill(ctx, body));
export const createBill = action<unknown, unknown, YardBillBody>((ctx, { body }) => service.createBill(ctx, body), HTTP_STATUS.CREATED);
export const listBills = action<unknown, YardBillQuery>((ctx, { query }) => service.listBills(ctx, query));
export const getBill = action<Id>((ctx, { params }) => service.getBill(ctx, params.id));
export const voidBill = action<Id, unknown, ReasonBody>((ctx, { params, body }) => service.voidBill(ctx, params.id, body));
export const register = action<unknown, YardRegisterQuery>((ctx, { query }) => service.register(ctx, query));
