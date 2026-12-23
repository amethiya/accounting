import type {
  BillMatchAcceptBody,
  BillMatchQuery,
  GoodsReceiptBody,
  OpenOrderQuery,
  ProcurementSettings,
  ReasonBody,
  RecordListQuery,
  RequisitionBody,
  RequisitionDecisionBody,
  RequisitionListQuery,
  RequisitionOrderBody,
  RequisitionUpdateBody,
  SupplierScoreQuery,
  VersionBody,
} from '@books/shared';

import * as service from './procurement.service.js';
import { HTTP_STATUS } from '../../common/http.js';
import { action, featureGuard } from '../../common/module-kit.js';

/** HTTP translation for procurement. No business rule lives here. */
interface Id {
  id: string;
}
export const guard = featureGuard('procurement');

export const listRequisitions = action<unknown, RequisitionListQuery>((ctx, { query }) => service.listRequisitions(ctx, query));
export const getRequisition = action<Id>((ctx, { params }) => service.getRequisition(ctx, params.id));
export const createRequisition = action<unknown, unknown, RequisitionBody>((ctx, { body }) => service.saveRequisition(ctx, null, body), HTTP_STATUS.CREATED);
export const updateRequisition = action<Id, unknown, RequisitionUpdateBody>((ctx, { params, body }) => service.saveRequisition(ctx, params.id, body));
export const submitRequisition = action<Id, unknown, VersionBody>((ctx, { params, body }) => service.submitRequisition(ctx, params.id, body));
export const decideRequisition = action<Id, unknown, RequisitionDecisionBody>((ctx, { params, body }) => service.decideRequisition(ctx, params.id, body));
export const cancelRequisition = action<Id, unknown, ReasonBody>((ctx, { params, body }) => service.cancelRequisition(ctx, params.id, body));
export const orderRequisition = action<Id, unknown, RequisitionOrderBody>((ctx, { params, body }) => service.orderRequisition(ctx, params.id, body), HTTP_STATUS.CREATED);
export const listOpenOrders = action<unknown, OpenOrderQuery>((ctx, { query }) => service.listOpenOrders(ctx, query));
export const getOrder = action<Id>((ctx, { params }) => service.getOrder(ctx, params.id));
export const billReceived = action<Id>((ctx, { params }) => service.billReceived(ctx, params.id), HTTP_STATUS.CREATED);
export const listReceipts = action<unknown, RecordListQuery>((ctx, { query }) => service.listReceipts(ctx, query));
export const getReceipt = action<Id>((ctx, { params }) => service.getReceipt(ctx, params.id));
export const receiveGoods = action<unknown, unknown, GoodsReceiptBody>((ctx, { body }) => service.receiveGoods(ctx, body), HTTP_STATUS.CREATED);
export const voidReceipt = action<Id, unknown, ReasonBody>((ctx, { params, body }) => service.voidReceipt(ctx, params.id, body));
export const listMatches = action<unknown, BillMatchQuery>((ctx, { query }) => service.listMatches(ctx, query));
export const acceptDifference = action<Id, unknown, BillMatchAcceptBody>((ctx, { params, body }) => service.acceptDifference(ctx, params.id, body));
export const supplierScores = action<unknown, SupplierScoreQuery>((ctx, { query }) => service.supplierScores(ctx, query));
export const getSettings = action((ctx) => service.getSettings(ctx));
export const saveSettings = action<unknown, unknown, ProcurementSettings>((ctx, { body }) => service.saveSettings(ctx, body));
