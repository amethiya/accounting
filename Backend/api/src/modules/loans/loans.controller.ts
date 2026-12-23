import type { LoanBody, LoanListQuery, LoanRateBody, LoanRepaymentBody, LoanUpdateBody, ReasonBody } from '@books/shared';

import * as service from './loans.service.js';
import { HTTP_STATUS } from '../../common/http.js';
import { action, featureGuard } from '../../common/module-kit.js';

/** HTTP translation for loans. No business rule lives here. */
interface Id {
  id: string;
}
export const guard = featureGuard('loans');

export const summary = action((ctx) => service.summary(ctx));
export const interest = action<unknown, { fyStart?: string }>((ctx, { query }) => service.interestReport(ctx, query.fyStart));
export const list = action<unknown, LoanListQuery>((ctx, { query }) => service.list(ctx, query));
export const get = action<Id>((ctx, { params }) => service.get(ctx, params.id));
export const create = action<unknown, unknown, LoanBody>((ctx, { body }) => service.create(ctx, body), HTTP_STATUS.CREATED);
export const update = action<Id, unknown, LoanUpdateBody>((ctx, { params, body }) => service.update(ctx, params.id, body));
export const repay = action<Id, unknown, LoanRepaymentBody>((ctx, { params, body }) => service.repay(ctx, params.id, body));
export const undoRepayment = action<Id & { repaymentId: string }, unknown, ReasonBody>((ctx, { params, body }) => service.undoRepayment(ctx, params.id, params.repaymentId, body));
export const changeRate = action<Id, unknown, LoanRateBody>((ctx, { params, body }) => service.changeRate(ctx, params.id, body));
