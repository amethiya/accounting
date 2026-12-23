import { noticeDetail, noticeListResponse, noticePeople, noticeSummary, practiceNoticeResponse } from '@books/shared';
import type { NoticeBody, NoticeCloseBody, NoticeFileKind, NoticeReplyBody, NoticeUpdateBody } from '@books/shared';

import { apiFetchBlob } from './client.js';
import type { BlobDownload } from './client.js';
import { moduleGet, moduleSend } from './module-client.js';

/** The filters as the address takes them (`mine` is sent as text). */
export interface NoticeListParams {
  page: number;
  pageSize: number;
  search?: string | undefined;
  show: string;
  tax?: string | undefined;
  mine?: boolean | undefined;
}

export const getNoticeSummary = (signal?: AbortSignal) => moduleGet('/notices/summary', noticeSummary, {}, signal);
export const getNoticePeople = (signal?: AbortSignal) => moduleGet('/notices/people', noticePeople, {}, signal);
export const listNotices = (params: NoticeListParams, signal?: AbortSignal) => moduleGet('/notices', noticeListResponse, params, signal);
export const getNotice = (id: string, signal?: AbortSignal) => moduleGet(`/notices/${id}`, noticeDetail, {}, signal);
export const createNotice = (body: NoticeBody) => moduleSend('POST', '/notices', noticeDetail, body);
export const updateNotice = (id: string, body: NoticeUpdateBody) => moduleSend('PUT', `/notices/${id}`, noticeDetail, body);
export const replyToNotice = (id: string, body: NoticeReplyBody) => moduleSend('POST', `/notices/${id}/reply`, noticeDetail, body);
export const closeNotice = (id: string, body: NoticeCloseBody) => moduleSend('POST', `/notices/${id}/close`, noticeDetail, body);
export const reopenNotice = (id: string, version: number) => moduleSend('POST', `/notices/${id}/reopen`, noticeDetail, { version });
export const removeNoticeFile = (id: string, fileId: string) => moduleSend('DELETE', `/notices/${id}/files/${fileId}`, noticeDetail);
/** The kind goes first: the server reads it before the files. */
export function addNoticeFiles(id: string, kind: NoticeFileKind, files: readonly File[]) {
  const form = new FormData();
  form.append('kind', kind);
  for (const file of files) form.append('file', file, file.name);
  return moduleSend('POST', `/notices/${id}/files`, noticeDetail, form);
}
export const fetchNoticeFile = (id: string, fileId: string): Promise<BlobDownload> => apiFetchBlob(`/notices/${id}/files/${fileId}/content`, { inline: '1' });

/** Every client's notices. Names its firm explicitly, like the other practice reads. */
export const listPracticeNotices = (firmId: string, params: NoticeListParams, signal?: AbortSignal) =>
  moduleGet('/practice/notices', practiceNoticeResponse, params, signal, { kind: 'scope', scopeType: 'ca_firm', scopeId: firmId });
