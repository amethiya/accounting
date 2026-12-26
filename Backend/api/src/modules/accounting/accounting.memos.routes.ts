import { memoBody, memoConvertBody, memoDetail, memoListQuery, memoListResponse, memoUpdateBody, recordIdParams as params, versionBody } from '@books/shared';
import type { MemoBody, MemoConvertBody, MemoListQuery, MemoUpdateBody, VersionBody } from '@books/shared';

import * as memos from './accounting.memos.service.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';
import { HTTP_STATUS } from '../../common/http.js';
import { action, companyGuard as preValidation } from '../../common/module-kit.js';

type Id = { id: string };

/** T-6504: memo entries, under `/api/v1/accounting/memos`. Runs on the accounting permissions. */
export const accountingMemosRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['accounting'];
  const one = { 200: memoDetail };
  app.get('/accounting/memos', { config: { requiredPermission: 'accounting.view' }, preValidation, schema: { tags, querystring: memoListQuery, response: { 200: memoListResponse } } }, action<unknown, MemoListQuery>((ctx, { query }) => memos.list(ctx, query)));
  app.get('/accounting/memos/:id', { config: { requiredPermission: 'accounting.view' }, preValidation, schema: { tags, params, response: one } }, action<Id>((ctx, { params: p }) => memos.get(ctx, p.id)));
  app.post('/accounting/memos', { config: { requiredPermission: 'accounting.create' }, preValidation, schema: { tags, body: memoBody, response: { 201: memoDetail } } }, action<unknown, unknown, MemoBody>((ctx, { body }) => memos.create(ctx, body), HTTP_STATUS.CREATED));
  app.put('/accounting/memos/:id', { config: { requiredPermission: 'accounting.edit' }, preValidation, schema: { tags, params, body: memoUpdateBody, response: one } }, action<Id, unknown, MemoUpdateBody>((ctx, { params: p, body }) => memos.update(ctx, p.id, body)));
  app.post('/accounting/memos/:id/convert', { config: { requiredPermission: 'accounting.create' }, preValidation, schema: { tags, params, body: memoConvertBody, response: one } }, action<Id, unknown, MemoConvertBody>((ctx, { params: p, body }) => memos.convert(ctx, p.id, body)));
  app.post('/accounting/memos/:id/cancel', { config: { requiredPermission: 'accounting.edit' }, preValidation, schema: { tags, params, body: versionBody, response: one } }, action<Id, unknown, VersionBody>((ctx, { params: p, body }) => memos.cancel(ctx, p.id, body)));
};
