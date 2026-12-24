import {
  fileContentQuery,
  noticeBody,
  noticeCloseBody,
  noticeDetail,
  noticeFileParams,
  noticeListQuery,
  noticeListResponse,
  noticePeople,
  noticeReplyBody,
  noticeSummary,
  noticeUpdateBody,
  practiceNoticeQuery,
  practiceNoticeResponse,
  recordIdParams as params,
  versionBody,
} from '@books/shared';

import * as controller from './notices.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';
import { companyGuard as preValidation } from '../../common/module-kit.js';
import { firmGuard } from '../gst/gst.practice.controller.js';

/**
 * Tax notices, under `/api/v1/notices`, and the firm's list over all its clients, `/api/v1/practice/notices`. Runs on the
 * GST permissions: the people who deal with the tax office. No company switch.
 */
export const noticesRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['notices'];
  const one = { 200: noticeDetail };

  app.get('/notices/summary', { config: { requiredPermission: 'gst.view' }, preValidation, schema: { tags, response: { 200: noticeSummary } } }, controller.summary);
  app.get('/notices/people', { config: { requiredPermission: 'gst.view' }, preValidation, schema: { tags, response: { 200: noticePeople } } }, controller.people);
  app.get('/notices', { config: { requiredPermission: 'gst.view' }, preValidation, schema: { tags, querystring: noticeListQuery, response: { 200: noticeListResponse } } }, controller.list);
  app.post('/notices', { config: { requiredPermission: 'gst.create' }, preValidation, schema: { tags, body: noticeBody, response: { 201: noticeDetail } } }, controller.create);
  app.get('/notices/:id', { config: { requiredPermission: 'gst.view' }, preValidation, schema: { tags, params, response: one } }, controller.get);
  app.put('/notices/:id', { config: { requiredPermission: 'gst.edit' }, preValidation, schema: { tags, params, body: noticeUpdateBody, response: one } }, controller.update);
  app.post('/notices/:id/reply', { config: { requiredPermission: 'gst.edit' }, preValidation, schema: { tags, params, body: noticeReplyBody, response: one } }, controller.reply);
  app.post('/notices/:id/close', { config: { requiredPermission: 'gst.edit' }, preValidation, schema: { tags, params, body: noticeCloseBody, response: one } }, controller.close);
  app.post('/notices/:id/reopen', { config: { requiredPermission: 'gst.edit' }, preValidation, schema: { tags, params, body: versionBody, response: one } }, controller.reopen);
  app.post('/notices/:id/files', { config: { requiredPermission: 'gst.edit' }, preValidation, schema: { tags, consumes: ['multipart/form-data'], params, response: { 201: noticeDetail } } }, controller.addFiles);
  app.get('/notices/:id/files/:fileId/content', { config: { requiredPermission: 'gst.view' }, preValidation, schema: { tags, params: noticeFileParams, querystring: fileContentQuery } }, controller.fileContent);
  app.delete('/notices/:id/files/:fileId', { config: { requiredPermission: 'gst.edit' }, preValidation, schema: { tags, params: noticeFileParams, response: one } }, controller.removeFile);

  app.get(
    '/practice/notices',
    { config: { requiredPermission: 'gst.view' }, preValidation: firmGuard, schema: { tags: ['practice'], summary: "Every client's tax notices", querystring: practiceNoticeQuery, response: { 200: practiceNoticeResponse } } },
    controller.listForFirm,
  );
};
