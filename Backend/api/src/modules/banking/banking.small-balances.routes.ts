import {
  cancelSmallBalanceBody,
  smallBalanceIdParams,
  smallBalanceResult,
  smallBalancesQuery,
  smallBalancesResponse,
  writeOffSmallBalancesBody,
  writeOffSmallBalancesResult,
  type CancelSmallBalanceBody,
  type SmallBalancesQuery,
  type WriteOffSmallBalancesBody,
} from '@books/shared';
import type { FastifyRequest } from 'fastify';

import { bankingCtxOf, companyGuard } from './banking.settlements.controller.js';
import * as service from './banking.small-balances.service.js';
import { HTTP_STATUS, type FastifyPluginAsyncZod } from '../../common/http.js';

/** T-5503, under `/banking/small-balances`. Clearing also needs the accounting keys a voucher needs; the service checks those. */
export const bankingSmallBalancesRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['banking'];
  const preValidation = companyGuard;
  const idOf = (request: FastifyRequest): string => (request.params as { id: string }).id;

  app.get(
    '/banking/small-balances',
    { config: { requiredPermission: 'banking.view' }, preValidation, schema: { tags, querystring: smallBalancesQuery, response: { 200: smallBalancesResponse } } },
    async (request) => service.getSmallBalances(await bankingCtxOf(request), request.query as SmallBalancesQuery),
  );
  app.post(
    '/banking/small-balances',
    { config: { requiredPermission: 'banking.edit' }, preValidation, schema: { tags, body: writeOffSmallBalancesBody, response: { 201: writeOffSmallBalancesResult } } },
    async (request, reply) => reply.status(HTTP_STATUS.CREATED).send(await service.writeOff(await bankingCtxOf(request), request.body as WriteOffSmallBalancesBody)),
  );
  app.post(
    '/banking/small-balances/:id/match',
    { config: { requiredPermission: 'banking.edit' }, preValidation, schema: { tags, params: smallBalanceIdParams, response: { 200: smallBalanceResult } } },
    async (request) => service.match(await bankingCtxOf(request), idOf(request)),
  );
  app.post(
    '/banking/small-balances/:id/cancel',
    { config: { requiredPermission: 'banking.edit' }, preValidation, schema: { tags, params: smallBalanceIdParams, body: cancelSmallBalanceBody, response: { 200: smallBalanceResult } } },
    async (request) => service.cancel(await bankingCtxOf(request), idOf(request), request.body as CancelSmallBalanceBody),
  );
};
