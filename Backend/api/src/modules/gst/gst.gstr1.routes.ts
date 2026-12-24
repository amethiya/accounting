import { gstReadinessQuery, gstReadinessView, gstr1SectionParams, gstr1SectionQuery, gstr1SectionResponse, gstr1SummaryQuery, gstr1SummaryView } from '@books/shared';

import * as gstr1 from './gst.gstr1.controller.js';
import * as readiness from './gst.readiness.controller.js';
import { companyGuard } from './gst.settings.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/** T-1902: the GSTR-1 working and readiness API, under `/api/v1/gst`. `requiredPermission` is literal at each call site. */
export const gstGstr1Routes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['gst'];
  const preValidation = companyGuard;

  app.get(
    '/gst/readiness',
    { config: { requiredPermission: 'gst.view' }, preValidation, schema: { tags, querystring: gstReadinessQuery, response: { 200: gstReadinessView } } },
    readiness.getReadiness,
  );
  app.get(
    '/gst/gstr1',
    { config: { requiredPermission: 'gst.view' }, preValidation, schema: { tags, querystring: gstr1SummaryQuery, response: { 200: gstr1SummaryView } } },
    gstr1.getSummary,
  );
  app.get(
    '/gst/gstr1/:section',
    {
      config: { requiredPermission: 'gst.view' },
      preValidation,
      schema: { tags, params: gstr1SectionParams, querystring: gstr1SectionQuery, response: { 200: gstr1SectionResponse } },
    },
    gstr1.getSection,
  );
};
