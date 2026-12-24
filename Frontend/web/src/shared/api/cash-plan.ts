import { cashItemList, cashItemView, cashPlanSettingsView, cashPlanView } from '@books/shared';
import type { CashItemBody, CashItemUpdateBody, CashPlanSettingsBody } from '@books/shared';

import { moduleGet, moduleSend } from './module-client.js';

export const getCashPlan = (signal?: AbortSignal) => moduleGet('/cash-plan', cashPlanView, {}, signal);
export const saveCashPlanSettings = (body: CashPlanSettingsBody) => moduleSend('PUT', '/cash-plan/settings', cashPlanSettingsView, body);
export const listCashItems = (signal?: AbortSignal) => moduleGet('/cash-plan/items', cashItemList, {}, signal);
export const createCashItem = (body: CashItemBody) => moduleSend('POST', '/cash-plan/items', cashItemView, body);
export const updateCashItem = (id: string, body: CashItemUpdateBody) => moduleSend('PUT', `/cash-plan/items/${id}`, cashItemView, body);
export const removeCashItem = (id: string, version: number) => moduleSend('POST', `/cash-plan/items/${id}/remove`, cashItemList, { version });
