import { EXPORT_ROW_LIMIT, brsReportParams, chequeRegisterReportParams, } from '@books/shared';
import { defineReport, registerReport } from './reports.registry.js';
import { AppError } from '../../common/errors.js';
import * as chequeService from '../banking/banking.cheques.service.js';
import * as reconciliationService from '../banking/banking.reconciliation.service.js';
/**
 * T-1709 - the two banking reports: the bank reconciliation statement (BRS) and the cheque register. `run` calls
 * the banking module's own read services (the ones behind `GET /banking/reconciliation/:id` and
 * `GET /banking/cheques`), so the file shows exactly what the screen shows. No new routes, no new data.
 * `toTable` uses the service's own BRS totals, never a re-sum.
 */
/** Banking services take the review context; the report context carries the admission and the caller the permissions. */
function bankingCtx(ctx, caller) {
    if (!ctx.via)
        throw new AppError('TENANCY_SCOPE_REQUIRED');
    return { client: ctx.client, companyId: ctx.companyId, actor: ctx.actor, via: ctx.via, permissions: caller.permissions };
}
const label = (labelKey) => ({ labelKey });
// ------------------------------------------------------------------ BRS
registerReport(defineReport({
    key: 'brs',
    params: brsReportParams,
    run: async (ctx, params, caller) => {
        const workspace = await reconciliationService.getWorkspace(bankingCtx(ctx, caller), params.bankAccountId, { asOf: params.asOf });
        return {
            account: workspace.account.bankAccount,
            asOf: workspace.asOf,
            brs: workspace.brs,
            unmatchedBook: workspace.unmatchedBook,
            unmatchedStatement: workspace.unmatchedStatement,
            truncated: workspace.truncated,
        };
    },
    toTable: async (_ctx, data) => {
        const { brs } = data;
        const rows = [];
        const line = (kind, labelKey, amount, depth = 0) => {
            rows.push({ kind, depth, cells: { particulars: label(labelKey), amount } });
        };
        line('data', 'brs.bookBalance', brs.bookBalance);
        line('data', 'brs.addChequesNotPresented', brs.addChequesNotPresented.total, 1);
        line('data', 'brs.lessDepositsNotCredited', brs.lessDepositsNotCredited.total, 1);
        line('data', 'brs.addBankCreditsNotInBooks', brs.addBankCreditsNotInBooks.total, 1);
        line('data', 'brs.lessBankDebitsNotInBooks', brs.lessBankDebitsNotInBooks.total, 1);
        line('total', 'brs.computedBankBalance', brs.computedBankBalance);
        line('data', 'brs.statementClosing', brs.statementClosing);
        line('total', 'brs.difference', brs.difference);
        rows.push({ kind: 'group', depth: 0, cells: { particulars: label('brs.unmatchedBookTitle') } });
        const book = data.unmatchedBook;
        for (const e of book) {
            rows.push({
                kind: 'data',
                depth: 1,
                cells: {
                    date: e.date,
                    number: e.number,
                    particulars: e.narration ?? e.type,
                    reference: e.chequeNumber ?? e.instrumentReference ?? e.reference,
                    amount: e.amount,
                },
            });
        }
        if (book.length === 0)
            rows.push({ kind: 'note', depth: 1, cells: { particulars: label('brs.none') } });
        rows.push({ kind: 'group', depth: 0, cells: { particulars: label('brs.unmatchedStatementTitle') } });
        const lines = data.unmatchedStatement;
        for (const l of lines) {
            rows.push({ kind: 'data', depth: 1, cells: { date: l.date, particulars: l.narration, reference: l.reference, amount: l.amount } });
        }
        if (lines.length === 0)
            rows.push({ kind: 'note', depth: 1, cells: { particulars: label('brs.none') } });
        const footnoteKeys = [];
        if (brs.statementClosingUnknown)
            footnoteKeys.push('footnote.brsStatementUnknown');
        if (data.truncated.unmatchedBook || data.truncated.unmatchedStatement)
            footnoteKeys.push('footnote.brsListsTruncated');
        return {
            titleKey: 'title.brs',
            subtitle: {
                asOf: data.asOf,
                filters: [{ labelKey: 'filter.bankAccount', value: `${data.account.name} (xxxx${data.account.accountNumberLast4})` }],
            },
            orientation: 'portrait',
            columns: [
                { key: 'date', labelKey: 'col.date', kind: 'date' },
                { key: 'number', labelKey: 'col.voucherNumber', kind: 'text' },
                { key: 'particulars', labelKey: 'col.particulars', kind: 'text' },
                { key: 'reference', labelKey: 'col.chequeRef', kind: 'text' },
                { key: 'amount', labelKey: 'col.amount', kind: 'signed_money' },
            ],
            rows,
            footnoteKeys,
        };
    },
}));
// ------------------------------------------------------------------ cheque register
registerReport(defineReport({
    key: 'cheque_register',
    params: chequeRegisterReportParams,
    run: async (ctx, params, caller) => {
        // Export paging off: one page of limit + 1 rows; a total above the limit is refused with the real count.
        const data = await chequeService.list(bankingCtx(ctx, caller), { ...params, page: 1, pageSize: EXPORT_ROW_LIMIT + 1, sort: 'chequeDate', order: 'desc' });
        if (data.total > EXPORT_ROW_LIMIT)
            throw new AppError('REPORTS_EXPORT_TOO_LARGE', { rows: data.total, limit: EXPORT_ROW_LIMIT });
        return data;
    },
    toTable: async (_ctx, data, params) => {
        const rows = data.data.map((c) => ({
            kind: 'data',
            depth: 0,
            cells: {
                chequeDate: c.chequeDate,
                chequeNumber: c.chequeNumber,
                direction: label(`direction.${c.direction}`),
                counterparty: c.counterparty?.name ?? null,
                bank: c.bankLedger.name,
                documentNumber: c.documentNumber,
                amount: c.amount,
                status: label(`chequeStatus.${c.registerStatus}`),
                presentedOn: c.presentedOn,
                clearedOn: c.cleared?.clearedOn ?? null,
            },
        }));
        const filters = [];
        if (params.direction)
            filters.push({ labelKey: 'filter.direction', valueKey: `direction.${params.direction}` });
        for (const status of params.status ?? [])
            filters.push({ labelKey: 'filter.chequeStatus', valueKey: `chequeStatus.${status}` });
        if (params.bankLedgerId) {
            const first = data.data.find((c) => c.bankLedger.id === params.bankLedgerId);
            filters.push({ labelKey: 'filter.bank', value: first?.bankLedger.name ?? params.bankLedgerId });
        }
        if (params.partyId) {
            const first = data.data.find((c) => c.counterparty?.id === params.partyId);
            filters.push({ labelKey: 'filter.party', value: first?.counterparty?.name ?? params.partyId });
        }
        if (params.search)
            filters.push({ labelKey: 'filter.search', value: params.search });
        return {
            titleKey: 'title.cheque_register',
            subtitle: { ...(params.from && params.to ? { range: { from: params.from, to: params.to } } : {}), filters },
            orientation: 'landscape',
            columns: [
                { key: 'chequeDate', labelKey: 'col.chequeDate', kind: 'date' },
                { key: 'chequeNumber', labelKey: 'col.chequeNumber', kind: 'text' },
                { key: 'direction', labelKey: 'col.direction', kind: 'text' },
                { key: 'counterparty', labelKey: 'col.counterparty', kind: 'text' },
                { key: 'bank', labelKey: 'col.bank', kind: 'text' },
                { key: 'documentNumber', labelKey: 'col.documentNumber', kind: 'text' },
                { key: 'amount', labelKey: 'col.amount', kind: 'money' },
                { key: 'status', labelKey: 'col.status', kind: 'text' },
                { key: 'presentedOn', labelKey: 'col.presentedOn', kind: 'date' },
                { key: 'clearedOn', labelKey: 'col.clearedOn', kind: 'date' },
            ],
            rows,
        };
    },
}));
//# sourceMappingURL=reports.banking.definitions.js.map