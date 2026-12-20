import type { CashFlowQuery, CashFlowResponse } from '@books/shared';
import type { AccountingCtx } from './accounting.types.js';
export declare function cashFlow(ctx: AccountingCtx, query: CashFlowQuery): Promise<CashFlowResponse>;
