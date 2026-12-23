import { itrPackExportBody, itrPackInfo, itrPackInfoQuery } from '@books/shared';

import { companyGuard } from './reports.controller.js';
import * as controller from './reports.itr-pack.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/** T-2005: the income-tax working papers. The service adds `accounting.view` to the declared key. */
export const reportsItrPackRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['reports'];

  app.get(
    '/reports/itr-pack',
    {
      config: { requiredPermission: 'reports.export' },
      preValidation: companyGuard,
      schema: { tags, summary: 'What the income-tax working papers of a year will hold', querystring: itrPackInfoQuery, response: { 200: itrPackInfo } },
    },
    controller.getInfo,
  );

  app.post(
    '/reports/itr-pack/export',
    {
      config: { requiredPermission: 'reports.export' },
      preValidation: companyGuard,
      schema: { tags, summary: 'Download the income-tax working papers (.xlsx)', body: itrPackExportBody },
    },
    controller.exportPack,
  );
};
