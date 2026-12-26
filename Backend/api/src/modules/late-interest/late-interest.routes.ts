import { lateInterestTermBody, lateInterestTermList, recordIdParams as params, versionBody, type LateInterestTermBody, type VersionBody } from '@books/shared';

import * as service from './late-interest.service.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';
import { action, companyGuard as preValidation } from '../../common/module-kit.js';

/** T-6703: the rates behind the interest-on-late-payments report, under `/api/v1/late-interest`. The report itself is `/reports/late-payment-interest`. */
export const lateInterestRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['late-interest'];
  const response = { 200: lateInterestTermList };
  app.get('/late-interest/terms', { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, response } }, action((ctx) => service.listTerms(ctx)));
  app.put(
    '/late-interest/terms',
    { config: { requiredPermission: 'accounting.edit' }, preValidation, schema: { tags, body: lateInterestTermBody, response } },
    action<unknown, unknown, LateInterestTermBody>((ctx, { body }) => service.saveTerm(ctx, body)),
  );
  app.post(
    '/late-interest/terms/:id/remove',
    { config: { requiredPermission: 'accounting.edit' }, preValidation, schema: { tags, params, body: versionBody, response } },
    action<{ id: string }, unknown, VersionBody>((ctx, { params: p, body }) => service.removeTerm(ctx, p.id, body.version)),
  );
};
