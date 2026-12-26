import { auditLockView } from '@books/shared';
import type { AuditLockBody, AuditPasswordBody } from '@books/shared';

import { moduleGet, moduleSend } from './module-client.js';

/** The auditor's lock (T-6506). */
const BASE = '/accounting/audit-lock';
export const getAuditLock = (signal?: AbortSignal) => moduleGet(BASE, auditLockView, {}, signal);
export const setAuditPassword = (body: AuditPasswordBody) => moduleSend('PUT', `${BASE}/password`, auditLockView, body);
export const removeAuditPassword = () => moduleSend('DELETE', `${BASE}/password`, auditLockView);
export const addAuditLock = (body: AuditLockBody) => moduleSend('POST', `${BASE}/locks`, auditLockView, body);
export const releaseAuditLock = (id: string, password: string) => moduleSend('POST', `${BASE}/locks/${id}/release`, auditLockView, { password });
