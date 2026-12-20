import { addGstRuleBody, gstRulesResponse, gstUqcCodesResponse } from '@books/shared';

import * as controller from './gst.platform.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/** T-1901 D8: the platform GST rules API, same shape as `/platform/retention` (T-4205 D6): `settings.*` plus platform scope. */
export const gstPlatformRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['platform'];

  app.get(
    '/platform/gst-rules',
    { config: { requiredPermission: 'settings.view' }, schema: { tags, summary: 'GST statutory rules with history', response: { 200: gstRulesResponse } } },
    controller.getRules,
  );
  app.post(
    '/platform/gst-rules',
    {
      config: { requiredPermission: 'settings.edit' },
      schema: { tags, summary: 'Add an effective-dated GST rule value', body: addGstRuleBody, response: { 201: gstRulesResponse } },
    },
    controller.postRule,
  );
  app.get(
    '/platform/uqc-codes',
    { config: { requiredPermission: 'settings.view' }, schema: { tags, summary: 'GST UQC codes', response: { 200: gstUqcCodesResponse } } },
    controller.getUqcCodes,
  );
};
