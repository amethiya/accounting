import type { TradingAccountBody, TradingAccountUpdateBody, TradingAssignBody, TradingItemQuery, TradingReportQuery } from '@books/shared';

import * as service from './trading-accounts.service.js';
import { HTTP_STATUS } from '../../common/http.js';
import { action, featureGuard } from '../../common/module-kit.js';

/** HTTP translation for trading accounts. No business rule lives here. */
export const guard = featureGuard('trading_accounts');

export const list = action((ctx) => service.list(ctx));
export const create = action<unknown, unknown, TradingAccountBody>((ctx, { body }) => service.create(ctx, body), HTTP_STATUS.CREATED);
export const update = action<{ id: string }, unknown, TradingAccountUpdateBody>((ctx, { params, body }) => service.update(ctx, params.id, body));
export const listItems = action<unknown, TradingItemQuery>((ctx, { query }) => service.listItems(ctx, query));
export const assignItems = action<unknown, unknown, TradingAssignBody>((ctx, { body }) => service.assign(ctx, 'item', body));
export const listLedgers = action((ctx) => service.listLedgers(ctx));
export const assignLedgers = action<unknown, unknown, TradingAssignBody>((ctx, { body }) => service.assign(ctx, 'ledger', body));
export const report = action<unknown, TradingReportQuery>((ctx, { query }) => service.report(ctx, query));
