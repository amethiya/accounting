import { loanDetail, loanInterestReport, loanSummary, loanView, paginated } from '@books/shared';
import type { LoanBody, LoanListQuery, LoanRateBody, LoanRepaymentBody, LoanUpdateBody, ReasonBody } from '@books/shared';

import { moduleGet, moduleSend } from './module-client.js';

export const getLoanSummary = (signal?: AbortSignal) => moduleGet('/loans/summary', loanSummary, {}, signal);
export const getLoanInterest = (fyStart: string | undefined, signal?: AbortSignal) => moduleGet('/loans/interest', loanInterestReport, { fyStart }, signal);
export const listLoans = (query: Partial<LoanListQuery>, signal?: AbortSignal) => moduleGet('/loans', paginated(loanView), query, signal);
export const getLoan = (id: string, signal?: AbortSignal) => moduleGet(`/loans/${id}`, loanDetail, {}, signal);
export const createLoan = (body: LoanBody) => moduleSend('POST', '/loans', loanDetail, body);
export const updateLoan = (id: string, body: LoanUpdateBody) => moduleSend('PUT', `/loans/${id}`, loanDetail, body);
export const repayLoan = (id: string, body: LoanRepaymentBody) => moduleSend('POST', `/loans/${id}/repayments`, loanDetail, body);
export const undoLoanRepayment = (id: string, repaymentId: string, body: ReasonBody) => moduleSend('POST', `/loans/${id}/repayments/${repaymentId}/undo`, loanDetail, body);
export const changeLoanRate = (id: string, body: LoanRateBody) => moduleSend('POST', `/loans/${id}/rate`, loanDetail, body);
