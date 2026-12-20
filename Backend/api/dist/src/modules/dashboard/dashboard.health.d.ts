import { type ClientHealthLevel, type ClientHealthReason } from '@books/shared';
/**
 * T-2703 D4 (Q-DASH-08) - THE one place the client health rule lives. Pure: no I/O, so changing the rule is a one-file edit.
 *   attention: a submitted item is past the firm SLA, a request is overdue, or a GSTR-1 / GSTR-3B for the board period is overdue.
 *   watch:     something is waiting for review, a request is open, or a return is due within 7 days.
 *   ok:        none of the above.
 * `null` request inputs (caller lacks `tasks.view`) never produce a request reason.
 */
export interface HealthInput {
    submitted: number;
    overSla: number;
    openRequests: number | null;
    overdueRequests: number | null;
    /** Unfiled return cells for the board period; `overdue` is the GST module's own verdict, `due` an ISO date. */
    returns: Array<{
        status: string;
        due: string;
        overdue: boolean;
    }>;
    /** Today in IST, `YYYY-MM-DD`. */
    today: string;
}
export interface HealthVerdict {
    health: ClientHealthLevel;
    reasons: ClientHealthReason[];
}
export declare function assessClient(i: HealthInput): HealthVerdict;
/** attention -> watch -> ok, then the oldest waiting submission first, then name. */
export declare function compareClients(a: {
    health: ClientHealthLevel;
    oldestSubmittedAt: string | null;
    name: string;
}, b: {
    health: ClientHealthLevel;
    oldestSubmittedAt: string | null;
    name: string;
}): number;
