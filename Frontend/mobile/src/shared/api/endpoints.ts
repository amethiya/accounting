import type {
  BusinessAlertsView,
  BusinessSummaryView,
  CompanyWithVia,
  CurrentBrand,
  DiscoveredCompany,
  ExpenseReceiptListResponse,
  ExpenseReceiptResponse,
  MyPermissionsResponse,
  MyScopeEntry,
  Paginated,
  PurchaseDocumentDetail,
  PurchaseDocumentSummary,
  QueueListResponse,
  QueueSummaryView,
  ReviewApproveResponse,
  ReviewCommentView,
  ReviewItemDetailView,
  ReviewItemListResponse,
  ReviewItemResponse,
  ReviewStatusView,
  SalesDocumentDetail,
  SalesDocumentSummary,
} from '@books/shared';

import { api, query } from './client';
import type { SessionUser } from '../session/types';

/** Everything the phone asks the API for. These are the web portal's own endpoints: the phone has none of its own. */

export interface LoginResult {
  accessToken: string;
  refreshToken: string;
  user: SessionUser;
  defaultScope: { scopeType: 'platform' | 'partner' | 'ca_firm' | 'company'; scopeId: string | null } | null;
}

export const login = (body: { email: string; password: string; mfaCode?: string }) =>
  api<LoginResult | { mfaRequired: true }>('/auth/login', { method: 'POST', body, workspace: null });
export const logout = () => api<void>('/auth/logout', { method: 'POST', workspace: null });

// --------------------------------------------------------------- workspaces

export const listScopes = (signal?: AbortSignal) =>
  api<Paginated<MyScopeEntry>>('/me/scopes?pageSize=50', { workspace: null, ...(signal ? { signal } : {}) });
export const listCompanies = (search: string, page: number, signal?: AbortSignal) =>
  api<Paginated<DiscoveredCompany>>(query('/companies', { search, page, pageSize: 30 }), { workspace: null, ...(signal ? { signal } : {}) });
/** Also records the switch in the audit log. */
export const openCompany = (id: string) => api<CompanyWithVia>(`/companies/${id}/switch`, { method: 'POST', workspace: null });
export const getCompany = (id: string, signal?: AbortSignal) => api<CompanyWithVia>(`/companies/${id}`, { workspace: { kind: 'company', id }, ...(signal ? { signal } : {}) });
export const myPermissions = (signal?: AbortSignal) => api<MyPermissionsResponse>('/me/permissions', signal ? { signal } : {});

/** The brand of the open firm or company: the firm's own, or the platform's. */
export const getCurrentBrand = () => api<CurrentBrand>('/branding/current');

// --------------------------------------------------------------------- home

export const businessSummary = (signal?: AbortSignal) => api<BusinessSummaryView>('/dashboard/business/summary', signal ? { signal } : {});
export const businessAlerts = (signal?: AbortSignal) => api<BusinessAlertsView>('/dashboard/business/alerts', signal ? { signal } : {});
export const firmQueueSummary = (signal?: AbortSignal) => api<QueueSummaryView>('/practice/review-queue/summary', signal ? { signal } : {});

// ---------------------------------------------------------------- approvals

const inCompany = (companyId: string | undefined) => (companyId ? { workspace: { kind: 'company' as const, id: companyId } } : {});

export const listWaitingForMe = (page: number, signal?: AbortSignal) =>
  api<ReviewItemListResponse>(query('/review/items', { awaiting: 'me', state: 'submitted', sort: 'submittedAt:asc', page, pageSize: 30 }), signal ? { signal } : {});
export const listSentByMe = (page: number, signal?: AbortSignal) =>
  api<ReviewItemListResponse>(query('/review/items', { mine: 'submitted', sort: 'stateChangedAt:desc', page, pageSize: 30 }), signal ? { signal } : {});
export const listFirmQueue = (cursor: string, signal?: AbortSignal) =>
  api<QueueListResponse>(query('/practice/review-queue', { state: 'submitted', sort: 'submittedAt:asc', cursor, limit: 30 }), signal ? { signal } : {});

export const getReviewItem = (id: string, companyId: string | undefined, signal?: AbortSignal) =>
  api<ReviewItemDetailView>(`/review/items/${id}`, { ...inCompany(companyId), ...(signal ? { signal } : {}) });
export const listComments = (id: string, companyId: string | undefined, signal?: AbortSignal) =>
  api<ReviewCommentView[]>(`/review/items/${id}/comments`, { ...inCompany(companyId), ...(signal ? { signal } : {}) });
export const startReview = (id: string, companyId: string | undefined) =>
  api<ReviewItemResponse>(`/review/items/${id}/open`, { method: 'POST', body: {}, ...inCompany(companyId) });
export const approveItem = (id: string, expectedVersion: number, companyId: string | undefined) =>
  api<ReviewApproveResponse>(`/review/items/${id}/approve`, { method: 'POST', body: { expectedVersion, confirmed: true }, ...inCompany(companyId) });
export const returnItem = (id: string, expectedVersion: number, comment: string, companyId: string | undefined) =>
  api<ReviewItemResponse>(`/review/items/${id}/reject`, { method: 'POST', body: { expectedVersion, comment }, ...inCompany(companyId) });

export const reviewStatus = (documentType: string, documentId: string, signal?: AbortSignal) =>
  api<ReviewStatusView>(query('/review/status', { documentType, documentId }), signal ? { signal } : {});
export const submitForReview = (body: { documentType: string; documentId: string; documentVersion: number }) =>
  api<ReviewItemResponse>('/review/submissions', { method: 'POST', body });

// ---------------------------------------------------------------- documents

export interface DocumentListParams {
  search: string;
  overdue: boolean;
  page: number;
}
const listParams = (p: DocumentListParams) => ({ search: p.search, overdue: p.overdue ? 'true' : undefined, page: p.page, pageSize: 30 });

export const listBills = (p: DocumentListParams, signal?: AbortSignal) =>
  api<Paginated<PurchaseDocumentSummary>>(query('/purchase/bills', listParams(p)), signal ? { signal } : {});
export const listInvoices = (p: DocumentListParams, signal?: AbortSignal) =>
  api<Paginated<SalesDocumentSummary>>(query('/sales/invoices', listParams(p)), signal ? { signal } : {});
export const getBill = (id: string, signal?: AbortSignal) =>
  api<PurchaseDocumentDetail>(`/purchase/bills/${id}`, signal ? { signal } : {});
export const getInvoice = (id: string, signal?: AbortSignal) =>
  api<SalesDocumentDetail>(`/sales/invoices/${id}`, signal ? { signal } : {});
export const invoicePdf = (id: string) => api<Uint8Array<ArrayBuffer>>(`/sales/invoices/${id}/pdf`, { accept: 'bytes' });
export const billAttachment = (documentId: string, attachmentId: string) =>
  api<Uint8Array<ArrayBuffer>>(`/purchase/documents/${documentId}/attachments/${attachmentId}/content`, { accept: 'bytes' });

// -------------------------------------------------------------- bill photos

export const listMyReceipts = (signal?: AbortSignal) =>
  api<ExpenseReceiptListResponse>('/expenses/receipts?uploadedBy=me&pageSize=20', signal ? { signal } : {});
export const uploadReceipt = (body: FormData) => api<ExpenseReceiptResponse>('/expenses/receipts', { method: 'POST', body });
