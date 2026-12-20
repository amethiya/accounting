import * as controller from './review.controller.js';
import {
  createReviewCommentBody,
  reviewCommentListResponse,
  reviewCommentView,
  reviewEventListResponse,
  reviewEventSeqParams,
  reviewEventSnapshotsView,
  reviewItemDetailView,
  reviewItemListQuery,
  reviewItemListResponse,
  reviewStatusQuery,
  reviewStatusView,
  approveReviewBody,
  bulkApproveBody,
  bulkApproveResult,
  discardReviewBody,
  openReviewBody,
  rejectReviewBody,
  reviewApproveResponse,
  reviewItemIdParams,
  reviewItemResponse,
  submitReviewBody,
  withdrawReviewBody,
} from './review.schema.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * The review pipeline API (T-1001), all under `/api/v1/review`, `X-Company-Id`
 * required. TWO-KEY routes (D15): the rbac plugin needs a literal
 * `requiredPermission` per route, so every route declares `company.view`
 * (held by every company and firm role) and the SERVICE then requires the
 * document type's own `<module>.<action>` from the admitting assignment's set,
 * fail-closed (`403 RBAC_PERMISSION_MISSING { permission }`). The RBAC matrix
 * suite must treat these as two-key routes. The company guard is a
 * `preValidation` hook so a company-less caller gets 403 before any body is
 * parsed; RLS sits underneath. No route takes a company id from the client.
 */
export const reviewRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['review'];
  const preValidation = controller.companyGuard;

  app.post(
    '/review/submissions',
    {
      config: { requiredPermission: 'company.view' },
      preValidation,
      schema: { tags, body: submitReviewBody, response: { 200: reviewItemResponse, 201: reviewItemResponse } },
    },
    controller.submit,
  );

  app.post(
    '/review/items/:id/withdraw',
    {
      config: { requiredPermission: 'company.view' },
      preValidation,
      schema: { tags, params: reviewItemIdParams, body: withdrawReviewBody, response: { 200: reviewItemResponse } },
    },
    controller.withdraw,
  );

  app.post(
    '/review/items/:id/open',
    {
      config: { requiredPermission: 'company.view' },
      preValidation,
      schema: { tags, params: reviewItemIdParams, body: openReviewBody, response: { 200: reviewItemResponse } },
    },
    controller.open,
  );

  // T-1004: one company per request; per-item authority is the single-approve rules (results, not request errors).
  app.post(
    '/review/items/bulk-approve',
    {
      config: { requiredPermission: 'company.view' },
      preValidation,
      schema: { tags, body: bulkApproveBody, response: { 200: bulkApproveResult } },
    },
    controller.bulkApprove,
  );

  app.post(
    '/review/items/:id/approve',
    {
      config: { requiredPermission: 'company.view' },
      preValidation,
      schema: { tags, params: reviewItemIdParams, body: approveReviewBody, response: { 200: reviewApproveResponse } },
    },
    controller.approve,
  );

  app.post(
    '/review/items/:id/reject',
    {
      config: { requiredPermission: 'company.view' },
      preValidation,
      schema: { tags, params: reviewItemIdParams, body: rejectReviewBody, response: { 200: reviewItemResponse } },
    },
    controller.reject,
  );

  app.post(
    '/review/items/:id/discard',
    {
      config: { requiredPermission: 'company.view' },
      preValidation,
      schema: { tags, params: reviewItemIdParams, body: discardReviewBody, response: { 200: reviewItemResponse } },
    },
    controller.discard,
  );

  // ---------------------------------------------------- T-1003 reads and comments
  // Same two-key shape: `company.view` here, the document type's `<module>.view` (or `.edit` to comment) in the service.

  app.get(
    '/review/items',
    {
      config: { requiredPermission: 'company.view' },
      preValidation,
      schema: { tags, querystring: reviewItemListQuery, response: { 200: reviewItemListResponse } },
    },
    controller.listItems,
  );

  app.get(
    '/review/items/:id',
    {
      config: { requiredPermission: 'company.view' },
      preValidation,
      schema: { tags, params: reviewItemIdParams, response: { 200: reviewItemDetailView } },
    },
    controller.getItem,
  );

  app.get(
    '/review/items/:id/events',
    {
      config: { requiredPermission: 'company.view' },
      preValidation,
      schema: { tags, params: reviewItemIdParams, response: { 200: reviewEventListResponse } },
    },
    controller.listEvents,
  );

  app.get(
    '/review/items/:id/events/:seq',
    {
      config: { requiredPermission: 'company.view' },
      preValidation,
      schema: { tags, params: reviewEventSeqParams, response: { 200: reviewEventSnapshotsView } },
    },
    controller.getEvent,
  );

  app.get(
    '/review/items/:id/comments',
    {
      config: { requiredPermission: 'company.view' },
      preValidation,
      schema: { tags, params: reviewItemIdParams, response: { 200: reviewCommentListResponse } },
    },
    controller.listComments,
  );

  app.post(
    '/review/items/:id/comments',
    {
      config: { requiredPermission: 'company.view' },
      preValidation,
      schema: { tags, params: reviewItemIdParams, body: createReviewCommentBody, response: { 201: reviewCommentView } },
    },
    controller.createComment,
  );

  app.get(
    '/review/status',
    {
      config: { requiredPermission: 'company.view' },
      preValidation,
      schema: { tags, querystring: reviewStatusQuery, response: { 200: reviewStatusView } },
    },
    controller.getStatus,
  );
};
