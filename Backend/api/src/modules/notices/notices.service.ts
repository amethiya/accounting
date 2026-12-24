import {
  FILES_PER_UPLOAD,
  NOTICE_FILES_MAX,
  NOTICE_SOON_DAYS,
  noticeFileFields,
  type NoticeBody,
  type NoticeCloseBody,
  type NoticeDetail,
  type NoticeFileKind,
  type NoticeListQuery,
  type NoticePeople,
  type NoticeReplyBody,
  type NoticeSummary,
  type NoticeUpdateBody,
  type NoticeView,
  type PracticeNoticeQuery,
  type PracticeNoticeResponse,
} from '@books/shared';

import * as repo from './notices.repository.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import type { TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import { assertRecordVersion, assertState, auditModule, daysBetween, fieldError, found, insertRow, isoTime, lockOn, nextCode, updateRow, type ModuleCtx } from '../../common/module-kit.js';
import { addDays } from '../accounting/accounting.rules.js';
import * as authService from '../auth/auth.service.js';
import type { StoredUpload } from '../documents/documents.service.js';
import { todayIst } from '../notifications/notifications.dates.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * Tax notices, kept by hand: what came, the last day to reply, who handles it, its papers and the reply. Nothing is read
 * from or sent to a government site, and nothing here touches the books.
 */
const soonLimit = (today: string): string => addDays(today, NOTICE_SOON_DAYS);

const toView = (n: repo.NoticeRow, today: string): NoticeView => ({
  id: n.id,
  code: n.code,
  tax: n.tax,
  subject: n.subject,
  reference: n.reference,
  receivedOn: n.receivedOn,
  replyBy: n.replyBy,
  daysLeft: n.status === 'open' ? daysBetween(today, n.replyBy) : null,
  demand: n.demand,
  handler: n.handlerId ? { id: n.handlerId, name: n.handlerName ?? '' } : null,
  status: n.status,
  fileCount: n.fileCount,
  version: n.version,
});

export async function list(ctx: ModuleCtx, q: NoticeListQuery) {
  const today = todayIst();
  const page = await repo.list(ctx, q, today, soonLimit(today), ctx.actor.userId);
  return { ...page, data: page.data.map((n) => toView(n, today)) };
}

export async function summary(ctx: ModuleCtx): Promise<NoticeSummary> {
  const today = todayIst();
  return repo.summary(ctx, today, soonLimit(today));
}

export async function get(ctx: ModuleCtx, id: string): Promise<NoticeDetail> {
  const n = found(await repo.find(ctx, id));
  const files = await repo.listFiles(ctx, id);
  return {
    ...toView(n, todayIst()),
    section: n.section,
    period: n.period,
    notes: n.notes,
    reply: n.reply,
    repliedOn: n.repliedOn,
    replyReference: n.replyReference,
    closedOn: n.closedOn,
    outcome: n.outcome,
    outcomeNote: n.outcomeNote,
    files: files.map((f) => ({ id: f.id, kind: f.kind, fileName: f.fileName, contentType: f.contentType, sizeBytes: f.sizeBytes, uploadedBy: f.uploadedBy, createdAt: isoTime(f.createdAt) })),
  };
}

/** Everyone who can work on this company's notices, on its own side and in its accounting firm. */
export async function people(ctx: ModuleCtx, tenancy: TenancyContext): Promise<NoticePeople> {
  const all = await tenancyService.withTemporaryScope(ctx.client, ctx.actor.userId, tenancy, { scopeType: 'platform', companyId: null, partnerId: null }, () =>
    tenancyService.listCompanyPeople(ctx.client, ctx.companyId),
  );
  const names = await authService.getUserBasics(all.filter((p) => p.keys.has('gst.view') && p.keys.has('gst.edit')).map((p) => p.userId));
  return { people: names.map((u) => ({ id: u.id, name: u.fullName })).sort((a, b) => a.name.localeCompare(b.name)) };
}

async function checkHandler(ctx: ModuleCtx, tenancy: TenancyContext, handlerId: string | null): Promise<void> {
  if (handlerId && !(await people(ctx, tenancy)).people.some((p) => p.id === handlerId)) throw fieldError('handlerId', 'OPTION_INVALID');
}

const valuesOf = (ctx: ModuleCtx, b: NoticeBody) => ({
  tax: b.tax,
  subject: b.subject,
  reference: b.reference || null,
  section: b.section || null,
  period: b.period || null,
  received_on: b.receivedOn,
  reply_by: b.replyBy,
  demand: b.demand,
  handler_id: b.handlerId,
  notes: b.notes || null,
  updated_by: ctx.actor.userId,
});

export async function create(ctx: ModuleCtx, tenancy: TenancyContext, body: NoticeBody): Promise<NoticeDetail> {
  if (body.receivedOn > todayIst()) throw fieldError('receivedOn', 'DATE_RANGE_INVALID');
  await checkHandler(ctx, tenancy, body.handlerId);
  const code = await nextCode(ctx, 'NT');
  const id = await insertRow(ctx, 'tax_notices', { code, ...valuesOf(ctx, body), created_by: ctx.actor.userId });
  await auditModule(ctx, AUDIT_ACTIONS.NOTICE_SAVED, 'tax_notice', id, { code, subject: body.subject, replyBy: body.replyBy });
  return get(ctx, id);
}

/** The notice as it stands, held against a second change until this one is done. */
async function lockNotice(ctx: ModuleCtx, id: string, version?: number): Promise<repo.NoticeRow> {
  await lockOn(ctx, `tax-notice:${id}`);
  const notice = found(await repo.find(ctx, id));
  if (version !== undefined) assertRecordVersion(notice.version, version);
  return notice;
}

export async function update(ctx: ModuleCtx, tenancy: TenancyContext, id: string, body: NoticeUpdateBody): Promise<NoticeDetail> {
  const n = await lockNotice(ctx, id, body.version);
  assertState(n.status !== 'closed');
  if (body.receivedOn > todayIst()) throw fieldError('receivedOn', 'DATE_RANGE_INVALID');
  // Someone who has since left may stay on the notice until it is given to another person.
  if (body.handlerId !== n.handlerId) await checkHandler(ctx, tenancy, body.handlerId);
  await updateRow(ctx, 'tax_notices', id, valuesOf(ctx, body));
  await auditModule(ctx, AUDIT_ACTIONS.NOTICE_SAVED, 'tax_notice', id, { code: n.code, subject: body.subject, replyBy: { from: n.replyBy, to: body.replyBy }, handlerId: { from: n.handlerId, to: body.handlerId } });
  return get(ctx, id);
}

function assertDay(path: string, day: string, n: repo.NoticeRow): void {
  if (day > todayIst() || day < n.receivedOn) throw fieldError(path, 'DATE_RANGE_INVALID');
}

/** Records a reply already sent, or corrects the one recorded. */
export async function reply(ctx: ModuleCtx, id: string, body: NoticeReplyBody): Promise<NoticeDetail> {
  const n = await lockNotice(ctx, id, body.version);
  assertState(n.status !== 'closed');
  assertDay('repliedOn', body.repliedOn, n);
  await updateRow(ctx, 'tax_notices', id, { status: 'replied', reply: body.reply, replied_on: body.repliedOn, reply_reference: body.replyReference || null, updated_by: ctx.actor.userId });
  await auditModule(ctx, AUDIT_ACTIONS.NOTICE_REPLIED, 'tax_notice', id, { code: n.code, repliedOn: body.repliedOn, replyReference: body.replyReference || null });
  return get(ctx, id);
}

export async function close(ctx: ModuleCtx, id: string, body: NoticeCloseBody): Promise<NoticeDetail> {
  const n = await lockNotice(ctx, id, body.version);
  assertState(n.status !== 'closed');
  assertDay('closedOn', body.closedOn, n);
  await updateRow(ctx, 'tax_notices', id, { status: 'closed', closed_on: body.closedOn, outcome: body.outcome, outcome_note: body.outcomeNote || null, updated_by: ctx.actor.userId });
  await auditModule(ctx, AUDIT_ACTIONS.NOTICE_CLOSED, 'tax_notice', id, { code: n.code, closedOn: body.closedOn, outcome: body.outcome });
  return get(ctx, id);
}

/** The office wrote again, or it was marked by mistake: the notice needs work once more. The recorded reply is kept. */
export async function reopen(ctx: ModuleCtx, id: string, version: number): Promise<NoticeDetail> {
  const n = await lockNotice(ctx, id, version);
  assertState(n.status !== 'open');
  await updateRow(ctx, 'tax_notices', id, { status: 'open', closed_on: null, outcome: null, outcome_note: null, updated_by: ctx.actor.userId });
  await auditModule(ctx, AUDIT_ACTIONS.NOTICE_REOPENED, 'tax_notice', id, { code: n.code, from: n.status });
  return get(ctx, id);
}

// --------------------------------------------------------------------------- papers

/** Checked before the first byte is written. */
export function beginUpload(raw: Record<string, string>): NoticeFileKind {
  const parsed = noticeFileFields.safeParse(raw);
  if (!parsed.success) throw fieldError('kind', 'OPTION_INVALID');
  return parsed.data.kind;
}

export async function addFiles(ctx: ModuleCtx, id: string, kind: NoticeFileKind, uploads: StoredUpload[]): Promise<NoticeDetail> {
  if (uploads.length < 1 || uploads.length > FILES_PER_UPLOAD) throw new AppError('DOCUMENT_FILE_MULTIPART_INVALID');
  const n = await lockNotice(ctx, id);
  if (n.fileCount + uploads.length > NOTICE_FILES_MAX) throw new AppError('NOTICE_FILES_FULL', { max: NOTICE_FILES_MAX });
  for (const u of uploads) {
    await insertRow(ctx, 'tax_notice_files', {
      id: u.id,
      notice_id: id,
      kind,
      storage_key: u.storageKey,
      file_name: u.fileName,
      content_type: u.contentType,
      size_bytes: u.sizeBytes,
      sha256: u.sha256,
      uploaded_by: ctx.actor.userId,
    });
    await auditModule(ctx, AUDIT_ACTIONS.NOTICE_FILE_ADDED, 'tax_notice', id, { code: n.code, kind, fileName: u.fileName, sizeBytes: u.sizeBytes });
  }
  return get(ctx, id);
}

export async function getFile(ctx: ModuleCtx, id: string, fileId: string): Promise<repo.NoticeFileRow> {
  const file = await repo.findFile(ctx, id, fileId);
  if (!file) throw new AppError('DOCUMENT_FILE_NOT_FOUND');
  return file;
}

/** Hidden, with its bytes kept, as everywhere else in the app. */
export async function removeFile(ctx: ModuleCtx, id: string, fileId: string): Promise<NoticeDetail> {
  const n = await lockNotice(ctx, id);
  const file = await getFile(ctx, id, fileId);
  await repo.removeFile(ctx, fileId, ctx.actor.userId);
  await auditModule(ctx, AUDIT_ACTIONS.NOTICE_FILE_REMOVED, 'tax_notice', id, { code: n.code, kind: file.kind, fileName: file.fileName });
  return get(ctx, id);
}

// ------------------------------------------------------------------- the firm's list

export async function listForFirm(input: { client: ModuleCtx['client']; userId: string; firmId: string }, q: PracticeNoticeQuery): Promise<PracticeNoticeResponse> {
  const today = todayIst();
  const scope = { ...input, staffOnly: !(await tenancyService.hasFirmWideReach(input.client, input.userId, input.firmId)) };
  const page = await repo.listForFirm(scope, q, today, soonLimit(today));
  return { ...page, data: page.data.map((n) => ({ ...toView(n, today), company: { id: n.companyId, name: n.companyName } })), summary: await repo.firmSummary(scope, today, soonLimit(today)) };
}

export const dueBetween = repo.dueBetween;
