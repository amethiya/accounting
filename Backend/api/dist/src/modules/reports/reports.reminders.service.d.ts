import { type ReminderTemplateBody, type ReminderTemplateQuery, type ReminderTemplateView, type ReminderDetail, type ReminderListQuery, type ReminderPreviewResponse, type ReminderView, type SendReminderBody } from '@books/shared';
import type { ReportCaller, ReportCtx } from './reports.types.js';
import type { TenancyContext } from '../../common/context.js';
/** `POST /payment-tracking/reminders/preview`. */
export declare function preview(ctx: ReportCtx, caller: ReportCaller, tenancy: TenancyContext, partyId: string): Promise<ReminderPreviewResponse>;
/** `GET /payment-tracking/reminders/template`: the company's text for a language (default: the company's language), or the built-in default. */
export declare function getTemplate(ctx: ReportCtx, caller: ReportCaller, q: ReminderTemplateQuery): Promise<ReminderTemplateView>;
/** `PUT /payment-tracking/reminders/template`: saves the company's default text for one language. */
export declare function putTemplate(ctx: ReportCtx, caller: ReportCaller, body: ReminderTemplateBody): Promise<ReminderTemplateView>;
/** `DELETE /payment-tracking/reminders/template?locale=`: back to the built-in default (idempotent). */
export declare function resetTemplate(ctx: ReportCtx, caller: ReportCaller, q: ReminderTemplateQuery): Promise<void>;
/** `POST /payment-tracking/reminders`. */
export declare function send(ctx: ReportCtx, caller: ReportCaller, tenancy: TenancyContext, body: SendReminderBody): Promise<ReminderView>;
/** `GET /payment-tracking/reminders`. */
export declare function list(ctx: ReportCtx, caller: ReportCaller, q: ReminderListQuery): Promise<{
    data: {
        status: "failed" | "queued" | "sent";
        id: string;
        createdAt: string;
        createdBy: {
            userId: string;
            fullName: string;
        };
        to: string[];
        partyId: string;
        partyName: string;
        includeOpenItems: boolean;
        totalDue: string;
        subject: string;
        failureCode: string | null;
        sentAt: string | null;
    }[];
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
}>;
/** `GET /payment-tracking/reminders/:id`: the only place the typed body and the snapshot are returned. */
export declare function get(ctx: ReportCtx, caller: ReportCaller, id: string): Promise<ReminderDetail>;
