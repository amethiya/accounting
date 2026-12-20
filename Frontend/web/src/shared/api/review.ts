import {
  bulkApproveResult,
  reviewApproveResponse,
  reviewCommentListResponse,
  reviewCommentView,
  reviewEventListResponse,
  reviewEventSnapshotsView,
  reviewItemDetailView,
  reviewItemListResponse,
  reviewItemResponse,
  reviewStatusView,
} from '@books/shared';
import type {
  ApproveReviewBody,
  BulkApproveBody,
  BulkApproveResult,
  CreateReviewCommentBody,
  DiscardReviewBody,
  RejectReviewBody,
  ReviewApproveResponse,
  ReviewCommentView,
  ReviewEventSnapshotsView,
  ReviewEventView,
  ReviewItemDetailView,
  ReviewItemListResponse,
  ReviewState,
  ReviewItemResponse,
  ReviewStatusView,
  SubmitReviewBody,
  WithdrawReviewBody,
} from '@books/shared';
import type { z } from 'zod';

import { apiFetch } from './client.js';

/**
 * Typed calls for the review pipeline (T-1001 #1, #2, #6; T-1003 #2-#7), author side. Checked
 * against the shared schemas in dev builds only, the `settings.ts` convention. The active
 * company travels as `X-Company-Id` from the session (HANDOFF section 9.8). The practice review
 * screen (T-1102 D2) works across clients without switching the acting context: it passes the
 * client's id as `companyId` on each call, which sends `X-Company-Id` and never `X-Scope`. That id
 * comes from the queue row the accountant opened, never typed in, and the server's admission
 * decides whether it is honoured.
 */

/** The per-request company override, spread into `apiFetch` options only when given. */
const forCompany = (companyId: string | undefined): { companyId?: string } => (companyId ? { companyId } : {});

const CONTRACT_CHECK_ENABLED = import.meta.env.DEV;

function checked<S extends z.ZodTypeAny>(schema: S, raw: unknown, what: string): z.infer<S> {
  if (CONTRACT_CHECK_ENABLED) {
    const result = schema.safeParse(raw);
    if (!result.success) {
      throw new Error(`shared/api/review.ts: ${what} did not match the shared schema: ${result.error.message}`);
    }
  }
  return raw as z.infer<S>;
}

export async function getReviewStatus(documentType: string, documentId: string, signal?: AbortSignal): Promise<ReviewStatusView> {
  const qs = new URLSearchParams({ documentType, documentId }).toString();
  const raw = await apiFetch<unknown>(`/review/status?${qs}`, { signal });
  return checked(reviewStatusView, raw, 'GET /review/status');
}

/** What the company-side lists ask for (T-1103): my submissions, or the documents waiting for me. */
export interface ReviewItemListParams {
  mine?: 'submitted' | undefined;
  awaiting?: 'me' | undefined;
  state?: readonly ReviewState[] | undefined;
  search?: string | undefined;
  /** `field:asc|desc`. */
  sort?: string | undefined;
  page?: number | undefined;
  pageSize?: number | undefined;
}

/** `GET /review/items` (T-1003 #1): the company's review items, offset-paged, shaped for the caller. */
export async function listReviewItems(params: ReviewItemListParams, signal?: AbortSignal): Promise<ReviewItemListResponse> {
  const qs = new URLSearchParams();
  if (params.mine) qs.set('mine', params.mine);
  if (params.awaiting) qs.set('awaiting', params.awaiting);
  for (const state of params.state ?? []) qs.append('state[]', state);
  if (params.search) qs.set('search', params.search);
  if (params.sort) qs.set('sort', params.sort);
  if (params.page) qs.set('page', String(params.page));
  if (params.pageSize) qs.set('pageSize', String(params.pageSize));
  const suffix = qs.toString();
  const raw = await apiFetch<unknown>(`/review/items${suffix ? `?${suffix}` : ''}`, { signal });
  return checked(reviewItemListResponse, raw, 'GET /review/items');
}

export async function getReviewItem(id: string, signal?: AbortSignal, companyId?: string): Promise<ReviewItemDetailView> {
  const raw = await apiFetch<unknown>(`/review/items/${id}`, { signal, ...forCompany(companyId) });
  return checked(reviewItemDetailView, raw, 'GET /review/items/:id');
}

export async function listReviewEvents(id: string, signal?: AbortSignal, companyId?: string): Promise<ReviewEventView[]> {
  const raw = await apiFetch<unknown>(`/review/items/${id}/events`, { signal, ...forCompany(companyId) });
  return checked(reviewEventListResponse, raw, 'GET /review/items/:id/events');
}

export async function getReviewEvent(id: string, seq: number, signal?: AbortSignal, companyId?: string): Promise<ReviewEventSnapshotsView> {
  const raw = await apiFetch<unknown>(`/review/items/${id}/events/${seq}`, { signal, ...forCompany(companyId) });
  return checked(reviewEventSnapshotsView, raw, 'GET /review/items/:id/events/:seq');
}

export async function listReviewComments(id: string, signal?: AbortSignal, companyId?: string): Promise<ReviewCommentView[]> {
  const raw = await apiFetch<unknown>(`/review/items/${id}/comments`, { signal, ...forCompany(companyId) });
  return checked(reviewCommentListResponse, raw, 'GET /review/items/:id/comments');
}

export async function postReviewComment(id: string, body: CreateReviewCommentBody, companyId?: string): Promise<ReviewCommentView> {
  const raw = await apiFetch<unknown>(`/review/items/${id}/comments`, { method: 'POST', body, ...forCompany(companyId) });
  return checked(reviewCommentView, raw, 'POST /review/items/:id/comments');
}

export async function submitForReview(body: SubmitReviewBody): Promise<ReviewItemResponse> {
  const raw = await apiFetch<unknown>('/review/submissions', { method: 'POST', body });
  return checked(reviewItemResponse, raw, 'POST /review/submissions');
}

export async function withdrawSubmission(id: string, body: WithdrawReviewBody): Promise<ReviewItemResponse> {
  const raw = await apiFetch<unknown>(`/review/items/${id}/withdraw`, { method: 'POST', body });
  return checked(reviewItemResponse, raw, 'POST /review/items/:id/withdraw');
}

export async function discardReviewedDocument(id: string, body: DiscardReviewBody): Promise<ReviewItemResponse> {
  const raw = await apiFetch<unknown>(`/review/items/${id}/discard`, { method: 'POST', body });
  return checked(reviewItemResponse, raw, 'POST /review/items/:id/discard');
}

// ------------------------------------------------- reviewer side (T-1001 #3-#5, T-1004)

/** `POST /review/items/:id/open`: marks the review as started. Idempotent on the server. */
export async function openReviewItem(id: string, companyId?: string): Promise<ReviewItemResponse> {
  const raw = await apiFetch<unknown>(`/review/items/${id}/open`, { method: 'POST', body: {}, ...forCompany(companyId) });
  return checked(reviewItemResponse, raw, 'POST /review/items/:id/open');
}

/** `POST /review/items/:id/approve`: posts the document. `confirmed: true` is the explicit confirmation (HANDOFF section 9.4). */
export async function approveReviewItem(id: string, body: ApproveReviewBody, companyId?: string): Promise<ReviewApproveResponse> {
  const raw = await apiFetch<unknown>(`/review/items/${id}/approve`, { method: 'POST', body, ...forCompany(companyId) });
  return checked(reviewApproveResponse, raw, 'POST /review/items/:id/approve');
}

/** `POST /review/items/:id/reject`: returns the document to its author with a required comment. */
export async function rejectReviewItem(id: string, body: RejectReviewBody, companyId?: string): Promise<ReviewItemResponse> {
  const raw = await apiFetch<unknown>(`/review/items/${id}/reject`, { method: 'POST', body, ...forCompany(companyId) });
  return checked(reviewItemResponse, raw, 'POST /review/items/:id/reject');
}

/**
 * `POST /review/items/bulk-approve`: one company per request (T-1004 D1), at most 100 items. The
 * `Idempotency-Key` makes a retry after a lost response replay the stored result instead of
 * posting twice.
 */
export async function bulkApproveReviewItems(body: BulkApproveBody, companyId: string, idempotencyKey: string): Promise<BulkApproveResult> {
  const raw = await apiFetch<unknown>('/review/items/bulk-approve', {
    method: 'POST',
    body,
    companyId,
    headers: { 'Idempotency-Key': idempotencyKey },
  });
  return checked(bulkApproveResult, raw, 'POST /review/items/bulk-approve');
}

/**
 * Every key starts `['review', <company key>]`: `QueryProvider` drops the family on a context
 * switch, and two companies never share an entry.
 */
export const reviewKeys = {
  all: ['review'] as const,
  company: (companyKey: string) => ['review', companyKey] as const,
  status: (companyKey: string, documentType: string, documentId: string) =>
    ['review', companyKey, 'status', documentType, documentId] as const,
  list: (companyKey: string, params: Omit<ReviewItemListParams, 'page' | 'pageSize'>) => ['review', companyKey, 'list', params] as const,
  item: (companyKey: string, itemId: string) => ['review', companyKey, 'item', itemId] as const,
  events: (companyKey: string, itemId: string) => ['review', companyKey, 'events', itemId] as const,
  event: (companyKey: string, itemId: string, seq: number) => ['review', companyKey, 'event', itemId, seq] as const,
  comments: (companyKey: string, itemId: string) => ['review', companyKey, 'comments', itemId] as const,
};
