import { onAccountListQuery, onAccountListResponse, putVoucherSettlementsBody, putVoucherSettlementsResponse, voucherSettlementDetail } from '@books/shared';
import { z } from 'zod';

import './banking.guards.js';
import * as controller from './banking.on-account.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Settle-on-account (T-4203), full `/banking/...` paths. Every `requiredPermission` is written literally at the call
 * site (a route without one denies). Registered before the `/:type` document routes so `on-account` is never read as a type.
 */
export const bankingOnAccountRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['banking'];
  const preValidation = controller.companyGuard;
  const params = z.object({ voucherId: z.string().uuid() });

  app.get(
    '/banking/on-account',
    { config: { requiredPermission: 'banking.view' }, preValidation, schema: { tags, querystring: onAccountListQuery, response: { 200: onAccountListResponse } } },
    controller.list,
  );
  app.get(
    '/banking/on-account/vouchers/:voucherId',
    { config: { requiredPermission: 'banking.view' }, preValidation, schema: { tags, params, response: { 200: voucherSettlementDetail } } },
    controller.detail,
  );
  app.put(
    '/banking/on-account/vouchers/:voucherId/settlements',
    {
      config: { requiredPermission: 'banking.edit' },
      preValidation,
      schema: { tags, params, body: putVoucherSettlementsBody, response: { 200: putVoucherSettlementsResponse } },
    },
    controller.put,
  );
};
