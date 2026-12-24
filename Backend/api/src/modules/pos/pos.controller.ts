import type { PosItemQuery, PosQuoteBody, PosReportQuery, PosReturnBody, PosSaleBody, PosSaleListQuery, PosSettingsBody, PosShiftListQuery, PosUndoBody, PosUpiQuery, ShiftCashBody, ShiftCloseBody, ShiftOpenBody, ShiftSettleBody } from '@books/shared';

import * as service from './pos.service.js';
import { HTTP_STATUS } from '../../common/http.js';
import { action, featureGuard } from '../../common/module-kit.js';

/** HTTP translation for shop billing. No business rule lives here. */
interface Id {
  id: string;
}
export const guard = featureGuard('pos');

export const counter = action((ctx) => service.getCounter(ctx));
export const getSettings = action((ctx) => service.getSettings(ctx));
export const saveSettings = action<unknown, unknown, PosSettingsBody>((ctx, { body }) => service.saveSettings(ctx, body));
export const items = action<unknown, PosItemQuery>((ctx, { query }) => service.listItems(ctx, query.search));
export const upiCode = action<unknown, PosUpiQuery>((ctx, { query }) => service.getUpiCode(ctx, query.amount));
export const quote = action<unknown, unknown, PosQuoteBody>((ctx, { body }) => service.quote(ctx, body));
export const listSales = action<unknown, PosSaleListQuery>((ctx, { query }) => service.listSales(ctx, query));
export const getSale = action<Id>((ctx, { params }) => service.getSale(ctx, params.id));
export const makeSale = action<unknown, unknown, PosSaleBody>((ctx, { body }) => service.makeSale(ctx, body), HTTP_STATUS.CREATED);
export const returnSale = action<Id, unknown, PosReturnBody>((ctx, { params, body }) => service.returnSale(ctx, params.id, body), HTTP_STATUS.CREATED);
export const undoSale = action<Id, unknown, PosUndoBody>((ctx, { params, body }) => service.undoSale(ctx, params.id, body.reason));
export const listShifts = action<unknown, PosShiftListQuery>((ctx, { query }) => service.listShifts(ctx, query));
export const getShift = action<Id>((ctx, { params }) => service.getShift(ctx, params.id));
export const openShift = action<unknown, unknown, ShiftOpenBody>((ctx, { body }) => service.openShift(ctx, body), HTTP_STATUS.CREATED);
export const moveCash = action<Id, unknown, ShiftCashBody>((ctx, { params, body }) => service.moveCash(ctx, params.id, body));
export const closeShift = action<Id, unknown, ShiftCloseBody>((ctx, { params, body }) => service.closeShift(ctx, params.id, body));
export const settleShift = action<Id, unknown, ShiftSettleBody>((ctx, { params, body }) => service.settleShift(ctx, params.id, body));
export const report = action<unknown, PosReportQuery>((ctx, { query }) => service.getReport(ctx, query));
