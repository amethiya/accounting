import { cashItemBody, cashItemList, cashItemUpdateBody, cashItemView, cashPlanSettingsBody, cashPlanSettingsView, cashPlanView, recordIdParams as params, versionBody } from '@books/shared';

import * as controller from './cash-plan.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';
import { companyGuard as preValidation } from '../../common/module-kit.js';

/** Cash in the next 90 days, under `/api/v1/cash-plan`. Runs on the banking permissions; no company switch. */
export const cashPlanRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['cash-plan'];

  app.get('/cash-plan', { config: { requiredPermission: 'banking.view' }, preValidation, schema: { tags, response: { 200: cashPlanView } } }, controller.plan);
  app.put('/cash-plan/settings', { config: { requiredPermission: 'banking.edit' }, preValidation, schema: { tags, body: cashPlanSettingsBody, response: { 200: cashPlanSettingsView } } }, controller.saveSettings);
  app.get('/cash-plan/items', { config: { requiredPermission: 'banking.view' }, preValidation, schema: { tags, response: { 200: cashItemList } } }, controller.items);
  app.post('/cash-plan/items', { config: { requiredPermission: 'banking.edit' }, preValidation, schema: { tags, body: cashItemBody, response: { 201: cashItemView } } }, controller.createItem);
  app.put('/cash-plan/items/:id', { config: { requiredPermission: 'banking.edit' }, preValidation, schema: { tags, params, body: cashItemUpdateBody, response: { 200: cashItemView } } }, controller.updateItem);
  app.post('/cash-plan/items/:id/remove', { config: { requiredPermission: 'banking.edit' }, preValidation, schema: { tags, params, body: versionBody, response: { 200: cashItemList } } }, controller.removeItem);
};
