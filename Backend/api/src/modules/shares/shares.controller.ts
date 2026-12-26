import type { ReasonBody, ScripBody, ScripListQuery, ScripPriceBody, ScripUpdateBody, ShareGainsQuery, ShareHoldingsQuery, ShareTradeBody, ShareTradeQuery } from '@books/shared';

import * as service from './shares.service.js';
import { HTTP_STATUS } from '../../common/http.js';
import { action, featureGuard } from '../../common/module-kit.js';

/** HTTP translation for share accounts. No business rule lives here. */
interface Id {
  id: string;
}
export const guard = featureGuard('share_accounts');

export const listScrips = action<unknown, ScripListQuery>((ctx, { query }) => service.listScrips(ctx, query));
export const createScrip = action<unknown, unknown, ScripBody>((ctx, { body }) => service.createScrip(ctx, body), HTTP_STATUS.CREATED);
export const updateScrip = action<Id, unknown, ScripUpdateBody>((ctx, { params, body }) => service.updateScrip(ctx, params.id, body));
export const setPrice = action<Id, unknown, ScripPriceBody>((ctx, { params, body }) => service.setPrice(ctx, params.id, body));
export const listTrades = action<unknown, ShareTradeQuery>((ctx, { query }) => service.listTrades(ctx, query));
export const createTrade = action<unknown, unknown, ShareTradeBody>((ctx, { body }) => service.createTrade(ctx, body), HTTP_STATUS.CREATED);
export const undoTrade = action<Id, unknown, ReasonBody>((ctx, { params, body }) => service.undoTrade(ctx, params.id, body));
export const holdings = action<unknown, ShareHoldingsQuery>((ctx, { query }) => service.holdings(ctx, query));
export const gains = action<unknown, ShareGainsQuery>((ctx, { query }) => service.gains(ctx, query.fyStart));
