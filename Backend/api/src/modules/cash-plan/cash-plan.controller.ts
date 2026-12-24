import type { CashItemBody, CashItemUpdateBody, CashPlanSettingsBody, VersionBody } from '@books/shared';

import * as service from './cash-plan.service.js';
import { HTTP_STATUS } from '../../common/http.js';
import { action } from '../../common/module-kit.js';

/** HTTP translation for the 90-day cash plan. No business rule lives here. */
interface Id {
  id: string;
}
export const plan = action((ctx) => service.plan(ctx));
export const items = action((ctx) => service.listItems(ctx));
export const createItem = action<unknown, unknown, CashItemBody>((ctx, { body }) => service.createItem(ctx, body), HTTP_STATUS.CREATED);
export const updateItem = action<Id, unknown, CashItemUpdateBody>((ctx, { params, body }) => service.updateItem(ctx, params.id, body));
export const removeItem = action<Id, unknown, VersionBody>((ctx, { params, body }) => service.removeItem(ctx, params.id, body.version));
export const saveSettings = action<unknown, unknown, CashPlanSettingsBody>((ctx, { body }) => service.saveSettings(ctx, body));
