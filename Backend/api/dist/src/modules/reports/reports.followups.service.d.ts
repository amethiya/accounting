import type { FollowUpBody, FollowUpCloseBody, FollowUpListQuery, FollowUpSummary, FollowUpUpdateBody, FollowUpView, OutstandingSide } from '@books/shared';
import type { ReportCaller, ReportCtx } from './reports.types.js';
import type { TenancyContext } from '../../common/context.js';
/** `POST /payment-tracking/{receivables,payables}/follow-ups`. */
export declare function create(ctx: ReportCtx, caller: ReportCaller, tenancy: TenancyContext, side: OutstandingSide, body: FollowUpBody): Promise<FollowUpView>;
/** `PUT /payment-tracking/{receivables,payables}/follow-ups/:id`. */
export declare function update(ctx: ReportCtx, caller: ReportCaller, tenancy: TenancyContext, side: OutstandingSide, id: string, body: FollowUpUpdateBody): Promise<FollowUpView>;
/** `POST /payment-tracking/{receivables,payables}/follow-ups/:id/close`. */
export declare function close(ctx: ReportCtx, caller: ReportCaller, side: OutstandingSide, id: string, body: FollowUpCloseBody): Promise<FollowUpView>;
/** `GET /payment-tracking/follow-ups`: `reports.view` plus at least one side's view key; other sides are filtered out. */
export declare function list(ctx: ReportCtx, caller: ReportCaller, q: FollowUpListQuery): Promise<{
    data: {
        status: "open" | "cancelled" | "done";
        id: string;
        version: number;
        updatedAt: string;
        createdAt: string;
        createdBy: {
            userId: string;
            fullName: string;
        };
        side: "receivable" | "payable";
        partyId: string;
        partyName: string;
        dueOn: string;
        note: string;
        overdue: boolean;
        closedAt: string | null;
        assignedTo: {
            userId: string;
            fullName: string;
        };
        closedBy: {
            userId: string;
            fullName: string;
        } | null;
    }[];
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
}>;
/** `GET /payment-tracking/follow-ups/summary` (D9): the badge counts, over the sides the caller may see. */
export declare function summary(ctx: ReportCtx, caller: ReportCaller): Promise<FollowUpSummary>;
