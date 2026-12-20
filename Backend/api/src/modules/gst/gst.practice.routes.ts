import { practiceGstStatusQuery, practiceGstStatusResponse } from '@books/shared';

import * as controller from './gst.practice.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/** T-1908 D7: the practice GST status board, `/api/v1/practice/gst/status`, firm scope, read-only. */
export const gstPracticeRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/practice/gst/status',
    {
      config: { requiredPermission: 'company.view' },
      preValidation: controller.firmGuard,
      schema: { tags: ['practice'], summary: "The firm's GST return status board", querystring: practiceGstStatusQuery, response: { 200: practiceGstStatusResponse } },
    },
    controller.status,
  );
};
