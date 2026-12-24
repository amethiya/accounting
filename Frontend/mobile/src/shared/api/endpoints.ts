import type {
  BusinessAlertsView,
  BusinessSummaryView,
  CompanyWithVia,
  CurrentBrand,
  DiscoveredCompany,
  ExpenseReceiptListResponse,
  ExpenseReceiptResponse,
  MarkMonthBody,
  MyPermissionsResponse,
  MyScopeEntry,
  NotificationListResponse,
  NotificationUnreadCountView,
  NotificationView,
  Paginated,
  PhoneBody,
  PortalMonthsView,
  PortalStatusBody,
  PortalUploadListResponse,
  PortalUploadResponse,
  PortalUploadStatus,
  PracticeUploadListResponse,
  PurchaseDocumentDetail,
  PurchaseDocumentSummary,
  QueueListResponse,
  QueueSummaryView,
  ReportCatalogResponse,
  ReportKey,
  ReportTableView,
  ReviewApproveResponse,
  ReviewCommentView,
  ReviewItemDetailView,
  ReviewItemListResponse,
  ReviewItemResponse,
  ReviewStatusView,
  SalesDocumentDetail,
  SalesDocumentSummary,
  SettlementView,
  SignOffDetailView,
  SignOffListResponse,
  TaskDiscussionView,
  TaskListResponse,
  TaskStatus,
  TaskSummaryView,
  TaskView,
} from '@books/shared';

import { api, query } from './client';
import type { SessionUser } from '../session/types';

/** Everything the phone asks the API for. The server is shared with the website; nothing else is. */

export interface LoginResult {
  accessToken: string;
  refreshToken: string;
  user: SessionUser;
  defaultScope: { scopeType: 'platform' | 'partner' | 'ca_firm' | 'company'; scopeId: string | null } | null;
}

export const login = (body: { email: string; password: string; mfaCode?: string; newPassword?: string }) =>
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

/** What is still open of each posted document, by its id. Drafts are not in the answer. */
export const openAmounts = (kind: 'bill' | 'invoice', ids: string[], signal?: AbortSignal) =>
  api<{ items: SettlementView[] }>(query(`/banking/settlements/${kind === 'bill' ? 'purchase-bills' : 'sales-invoices'}`, { ids: ids.join(',') }), signal ? { signal } : {});

// -------------------------------------------------------------- bill photos

export const listMyReceipts = (signal?: AbortSignal) =>
  api<ExpenseReceiptListResponse>('/expenses/receipts?uploadedBy=me&pageSize=20', signal ? { signal } : {});
export const uploadReceipt = (body: FormData) => api<ExpenseReceiptResponse>('/expenses/receipts', { method: 'POST', body });

// ------------------------------------------------------------------ alerts

export const listAlerts = (page: number, signal?: AbortSignal) => api<NotificationListResponse>(query('/notifications', { page, pageSize: 30 }), signal ? { signal } : {});
export const unreadAlerts = (signal?: AbortSignal) => api<NotificationUnreadCountView>('/notifications/unread-count', signal ? { signal } : {});
export const readAlert = (id: string) => api<NotificationView>(`/notifications/${id}/read`, { method: 'POST' });
export const readAllAlerts = () => api<void>('/notifications/read-all', { method: 'POST' });
export const savePhone = (body: PhoneBody) => api<void>('/notifications/phone', { method: 'PUT', body, workspace: null });
export const removePhone = () => api<void>('/notifications/phone', { method: 'DELETE', workspace: null });

// ------------------------------------------------------------------ papers

export const listPapers = (params: { status?: PortalUploadStatus; page: number }, signal?: AbortSignal) =>
  api<PortalUploadListResponse>(query('/portal/uploads', { ...params, pageSize: 30 }), signal ? { signal } : {});
export const listCustomerPapers = (params: { status: PortalUploadStatus; search: string; page: number }, signal?: AbortSignal) =>
  api<PracticeUploadListResponse>(query('/practice/portal/uploads', { ...params, pageSize: 30 }), signal ? { signal } : {});
export const sendPapers = (body: FormData) => api<PortalUploadResponse>('/portal/uploads', { method: 'POST', body });
export const paperFile = (id: string, companyId: string | undefined) => api<Uint8Array<ArrayBuffer>>(`/portal/uploads/${id}/content`, { accept: 'bytes', ...inCompany(companyId) });
export const markPapers = (body: PortalStatusBody, companyId: string | undefined) => api<{ updated: number }>('/portal/uploads/status', { method: 'POST', body, ...inCompany(companyId) });
export const removePaper = (id: string) => api<void>(`/portal/uploads/${id}`, { method: 'DELETE' });
export const paperMonths = (signal?: AbortSignal) => api<PortalMonthsView>('/portal/months', signal ? { signal } : {});
export const markMonth = (body: MarkMonthBody) => api<PortalMonthsView>('/portal/months/mark', { method: 'POST', body });

// ------------------------------------------------------------- final figures

export const listSignOffs = (status: 'waiting' | undefined, signal?: AbortSignal) =>
  api<SignOffListResponse>(query('/sign-offs', { status, pageSize: 50 }), signal ? { signal } : {});
export const getSignOff = (id: string, companyId: string | undefined, signal?: AbortSignal) =>
  api<SignOffDetailView>(`/sign-offs/${id}`, { ...inCompany(companyId), ...(signal ? { signal } : {}) });
export const approveSignOff = (id: string, companyId: string | undefined) =>
  api<SignOffDetailView>(`/sign-offs/${id}/approve`, { method: 'POST', body: { checked: true }, ...inCompany(companyId) });
export const askSignOffChanges = (id: string, note: string, companyId: string | undefined) =>
  api<SignOffDetailView>(`/sign-offs/${id}/ask-changes`, { method: 'POST', body: { note }, ...inCompany(companyId) });

// ------------------------------------------------------------------ reports

export const reportCatalog = (companyId: string | undefined, signal?: AbortSignal) =>
  api<ReportCatalogResponse>('/reports/catalog', { ...inCompany(companyId), ...(signal ? { signal } : {}) });
/** Stock reports have their own address, because they need their own permission. */
const reportPath = (key: ReportKey, stock: boolean) => `/reports/${stock ? 'stock/' : ''}${key}`;
export interface ReportRequest {
  key: ReportKey;
  stock: boolean;
  params: Record<string, string>;
  companyId: string | undefined;
}
export const readReport = ({ key, stock, params, companyId }: ReportRequest, signal?: AbortSignal) =>
  api<ReportTableView>(`${reportPath(key, stock)}/table`, { method: 'POST', body: { params }, ...inCompany(companyId), ...(signal ? { signal } : {}) });
/** The person pressed "Share PDF", which is the confirmation the server asks for. */
export const reportPdf = ({ key, stock, params, companyId }: ReportRequest) =>
  api<Uint8Array<ArrayBuffer>>(`${reportPath(key, stock)}/export`, { method: 'POST', body: { format: 'pdf', params, confirmed: true }, accept: 'bytes', ...inCompany(companyId) });

// -------------------------------------------------------------------- tasks

export const taskSummary = (signal?: AbortSignal) => api<TaskSummaryView>('/practice/tasks/summary', signal ? { signal } : {});
export const listTasks = (params: { status?: TaskStatus; assignee?: 'me'; sort?: 'completedAt:desc'; page: number }, signal?: AbortSignal) =>
  api<TaskListResponse>(query('/practice/tasks', { ...params, pageSize: 30 }), signal ? { signal } : {});
export const getTask = (id: string, signal?: AbortSignal) => api<TaskView>(`/practice/tasks/${id}`, signal ? { signal } : {});
export const createTask = (body: { title: string; dueOn: string | null; assigneeId: string }) => api<TaskView>('/practice/tasks', { method: 'POST', body });
export const updateTask = (id: string, body: { expectedVersion: number; status?: TaskStatus; assigneeId?: string }) => api<TaskView>(`/practice/tasks/${id}`, { method: 'PUT', body });
export const taskDiscussion = (id: string, signal?: AbortSignal) => api<TaskDiscussionView>(`/practice/tasks/${id}/discussion`, signal ? { signal } : {});
export const tickStep = (id: string, stepId: string, done: boolean) => api<TaskDiscussionView>(`/practice/tasks/${id}/steps/${stepId}`, { method: 'PUT', body: { done } });
export const addTaskComment = (id: string, body: string) => api<TaskDiscussionView>(`/practice/tasks/${id}/comments`, { method: 'POST', body: { body } });
