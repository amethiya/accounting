import { EXPORT_ROW_LIMIT, bankBookQuery, cashBookQuery, voucherRegisterQuery, dayBookQuery, ledgerBalancesQuery, ledgerStatementQuery, trialBalanceQuery, } from '@books/shared';
import { Decimal } from 'decimal.js';
import { z } from 'zod';
import { defineReport, registerReport } from './reports.registry.js';
import { balanceCell, moneyOrBlank } from './reports.table.js';
import { AppError } from '../../common/errors.js';
import * as accountingReports from '../accounting/accounting.reports.service.js';
import * as mastersService from '../masters/masters.service.js';
/**
 * T-1701 D9 / T-1702 D1 - the four books reports that already exist. `run` only calls the accounting module's
 * read service (the same functions behind `GET /accounting/...`), so shapes and figures cannot drift; with
 * `{ export: true }` it asks that service for one page as large as the export limit plus one and refuses when
 * the report is larger. `toTable` lays the typed data out as the neutral report table; every total row uses the
 * service's own totals, never a re-sum, so the file matches the JSON to the paisa.
 */
const acct = (ctx) => ({ client: ctx.client, companyId: ctx.companyId, actor: ctx.actor });
/** Export paging off: one page of limit + 1 rows; a `total` above the limit is refused with the real count. */
const EXPORT_PAGE = { page: 1, pageSize: EXPORT_ROW_LIMIT + 1 };
function guardTotal(total) {
    if (total > EXPORT_ROW_LIMIT)
        throw new AppError('REPORTS_EXPORT_TOO_LARGE', { rows: total, limit: EXPORT_ROW_LIMIT });
}
const label = (labelKey) => ({ labelKey });
const nonZero = (amount) => (new Decimal(amount).isZero() ? null : amount);
// ------------------------------------------------------------------ day book
registerReport(defineReport({
    key: 'day_book',
    params: dayBookQuery,
    run: async (ctx, params, _caller, opts) => {
        if (!opts?.export)
            return accountingReports.dayBook(acct(ctx), params);
        const data = await accountingReports.dayBook(acct(ctx), { ...params, ...EXPORT_PAGE });
        guardTotal(data.total);
        return data;
    },
    toTable: async (_ctx, data, params) => {
        const showStatus = params.includeVoided;
        const columns = [
            { key: 'date', labelKey: 'col.date', kind: 'date' },
            { key: 'type', labelKey: 'col.type', kind: 'text' },
            { key: 'number', labelKey: 'col.number', kind: 'text' },
            ...(showStatus ? [{ key: 'status', labelKey: 'col.status', kind: 'text' }] : []),
            { key: 'ledger', labelKey: 'col.ledger', kind: 'text' },
            { key: 'narration', labelKey: 'col.narration', kind: 'text' },
            { key: 'debit', labelKey: 'col.debit', kind: 'money' },
            { key: 'credit', labelKey: 'col.credit', kind: 'money' },
        ];
        const rows = [];
        let day = null;
        let dayDebit = new Decimal(0);
        let dayCredit = new Decimal(0);
        const closeDay = () => {
            if (day === null)
                return;
            rows.push({ kind: 'subtotal', depth: 1, cells: { ledger: label('row.dayTotal'), debit: dayDebit.toFixed(2), credit: dayCredit.toFixed(2) } });
        };
        for (const voucher of data.data) {
            if (voucher.date !== day) {
                closeDay();
                day = voucher.date;
                dayDebit = new Decimal(0);
                dayCredit = new Decimal(0);
                rows.push({ kind: 'group', depth: 0, cells: { date: voucher.date } });
            }
            const voided = voucher.status === 'voided';
            voucher.lines.forEach((line, index) => {
                if (!voided) {
                    dayDebit = dayDebit.plus(line.debit);
                    dayCredit = dayCredit.plus(line.credit);
                }
                rows.push({
                    kind: 'data',
                    depth: 1,
                    cells: {
                        date: voucher.date,
                        type: label(`voucherType.${voucher.type}`),
                        number: voucher.number,
                        ...(showStatus ? { status: voided ? label('status.voided') : null } : {}),
                        ledger: line.ledger.name,
                        narration: line.narration ?? (index === 0 ? voucher.narration : null),
                        debit: moneyOrBlank(line.debit),
                        credit: moneyOrBlank(line.credit),
                    },
                });
            });
        }
        closeDay();
        rows.push({ kind: 'total', depth: 0, cells: { ledger: label('row.total'), debit: data.totals.debit, credit: data.totals.credit } });
        return {
            titleKey: 'title.day_book',
            subtitle: {
                range: { from: params.dateFrom, to: params.dateTo },
                filters: [
                    ...(params.type ? [{ labelKey: 'filter.voucherType', valueKey: `voucherType.${params.type}` }] : []),
                    ...(params.includeVoided ? [{ labelKey: 'filter.includeVoided', valueKey: 'value.yes' }] : []),
                ],
            },
            orientation: 'landscape',
            columns,
            rows,
            footnoteKeys: params.includeVoided ? ['footnote.voidedExcluded'] : [],
        };
    },
}));
// -------------------------------------------------------- ledger statement
registerReport(defineReport({
    key: 'ledger_statement',
    params: ledgerStatementQuery.extend({ ledgerId: z.string().uuid() }),
    run: async (ctx, { ledgerId, ...query }, _caller, opts) => {
        if (!opts?.export)
            return accountingReports.ledgerStatement(acct(ctx), ledgerId, query);
        const data = await accountingReports.ledgerStatement(acct(ctx), ledgerId, { ...query, ...EXPORT_PAGE });
        guardTotal(data.total);
        return data;
    },
    toTable: async (_ctx, data, params) => {
        const rows = [
            { kind: 'group', depth: 0, cells: { narration: label('row.opening'), balance: balanceCell(data.opening) } },
            ...data.data.map((r) => ({
                kind: 'data',
                depth: 0,
                cells: {
                    date: r.date,
                    type: label(`voucherType.${r.type}`),
                    number: r.number,
                    counterLedgers: r.counterLedgers.map((c) => c.name).join(', ') +
                        (r.counterLedgerCount > r.counterLedgers.length ? ` (+${r.counterLedgerCount - r.counterLedgers.length})` : ''),
                    narration: r.narration,
                    debit: nonZero(r.debit),
                    credit: nonZero(r.credit),
                    balance: balanceCell(r.balance),
                },
            })),
            { kind: 'total', depth: 0, cells: { narration: label('row.total'), debit: data.totals.debit, credit: data.totals.credit } },
            { kind: 'total', depth: 0, cells: { narration: label('row.closing'), balance: balanceCell(data.closing) } },
        ];
        return {
            titleKey: 'title.ledger_statement',
            subtitle: {
                range: { from: params.dateFrom, to: params.dateTo },
                filters: [{ labelKey: 'filter.ledger', value: `${data.ledger.name} (${data.ledger.groupName})` }],
            },
            orientation: 'landscape',
            columns: [
                { key: 'date', labelKey: 'col.date', kind: 'date' },
                { key: 'type', labelKey: 'col.type', kind: 'text' },
                { key: 'number', labelKey: 'col.number', kind: 'text' },
                { key: 'counterLedgers', labelKey: 'col.counterLedgers', kind: 'text' },
                { key: 'narration', labelKey: 'col.narration', kind: 'text' },
                { key: 'debit', labelKey: 'col.debit', kind: 'money' },
                { key: 'credit', labelKey: 'col.credit', kind: 'money' },
                { key: 'balance', labelKey: 'col.balance', kind: 'balance' },
            ],
            rows,
        };
    },
}));
// ----------------------------------------------------------- ledger balances
registerReport(defineReport({
    key: 'ledger_balances',
    params: ledgerBalancesQuery,
    run: async (ctx, params, _caller, opts) => {
        if (!opts?.export)
            return accountingReports.ledgerBalances(acct(ctx), params);
        const data = await accountingReports.ledgerBalances(acct(ctx), { ...params, ...EXPORT_PAGE });
        guardTotal(data.total);
        return data;
    },
    toTable: async (ctx, data, params) => {
        const filters = [];
        if (params.groupId) {
            const groups = await mastersService.listReportGroups(ctx.client, ctx.companyId);
            filters.push({ labelKey: 'filter.group', value: groups.find((g) => g.id === params.groupId)?.name ?? '' });
        }
        if (params.search)
            filters.push({ labelKey: 'filter.search', value: params.search });
        filters.push({ labelKey: 'filter.nonZeroOnly', valueKey: params.nonZeroOnly ? 'value.yes' : 'value.no' });
        return {
            titleKey: 'title.ledger_balances',
            subtitle: { asOf: params.asOf, filters },
            orientation: 'portrait',
            columns: [
                { key: 'ledger', labelKey: 'col.ledger', kind: 'text' },
                { key: 'group', labelKey: 'col.group', kind: 'text' },
                { key: 'balance', labelKey: 'col.balance', kind: 'balance' },
            ],
            rows: data.data.map((r) => ({ kind: 'data', depth: 0, cells: { ledger: r.name, group: r.groupName, balance: balanceCell(r.balance) } })),
        };
    },
}));
// ------------------------------------------------------------- trial balance
/** A balance split over a Dr and a Cr column, so every column total equals the JSON total exactly. */
function split(b) {
    return b.side === 'dr' ? { dr: b.amount, cr: null } : { dr: null, cr: b.amount };
}
registerReport(defineReport({
    key: 'trial_balance',
    params: trialBalanceQuery,
    run: (ctx, params) => accountingReports.trialBalance(acct(ctx), params),
    toTable: async (_ctx, data, params) => {
        const rows = data.rows.map((r) => {
            const opening = split(r.opening);
            const closing = split(r.closing);
            return {
                kind: r.kind === 'group' ? 'group' : 'data',
                depth: Math.min(Math.max(r.depth, 0), 6),
                cells: {
                    name: r.kind === 'stock' ? label('row.openingStock') : r.name,
                    openingDr: opening.dr,
                    openingCr: opening.cr,
                    debit: nonZero(r.debit),
                    credit: nonZero(r.credit),
                    closingDr: closing.dr,
                    closingCr: closing.cr,
                },
            };
        });
        for (const [labelKey, value] of [
            ['row.openingDifference', data.synthetic.openingDifference],
            ['row.profitLossPriorYears', data.synthetic.profitLossPriorYears],
        ]) {
            if (!value)
                continue;
            const side = split(value);
            // A synthetic row has no movement: it sits unchanged in the opening and the closing.
            rows.push({
                kind: 'data',
                depth: 0,
                cells: { name: label(labelKey), openingDr: side.dr, openingCr: side.cr, closingDr: side.dr, closingCr: side.cr },
            });
        }
        const t = data.totals;
        rows.push({
            kind: 'total',
            depth: 0,
            cells: {
                name: label('row.total'),
                openingDr: t.openingDr,
                openingCr: t.openingCr,
                debit: t.debit,
                credit: t.credit,
                closingDr: t.closingDr,
                closingCr: t.closingCr,
            },
        });
        return {
            titleKey: 'title.trial_balance',
            subtitle: {
                range: { from: params.dateFrom, to: params.dateTo },
                filters: [
                    { labelKey: 'filter.financialYear', value: data.range.fyLabel },
                    { labelKey: 'filter.view', valueKey: `value.${params.view}` },
                    ...(params.showZero ? [{ labelKey: 'filter.showZero', valueKey: 'value.shown' }] : []),
                ],
            },
            orientation: 'landscape',
            columns: [
                { key: 'name', labelKey: 'col.particulars', kind: 'text' },
                { key: 'openingDr', labelKey: 'col.openingDr', kind: 'money' },
                { key: 'openingCr', labelKey: 'col.openingCr', kind: 'money' },
                { key: 'debit', labelKey: 'col.debit', kind: 'money' },
                { key: 'credit', labelKey: 'col.credit', kind: 'money' },
                { key: 'closingDr', labelKey: 'col.closingDr', kind: 'money' },
                { key: 'closingCr', labelKey: 'col.closingCr', kind: 'money' },
            ],
            rows,
            footnoteKeys: [
                ...(data.meta?.warnings.some((w) => w.code === 'REPORTS_STOCK_COST_MISSING') ? ['footnote.stockCostMissing'] : []),
                ...(data.meta?.warnings.some((w) => w.code === 'REPORTS_STOCK_LEDGER_BALANCE') ? ['footnote.stockLedgerBalance'] : []),
            ],
        };
    },
}));
// ------------------------------------------------- T-1703: cash book, bank book
/** Cash and bank book share one layout: opening, one row per posted line on the money ledger(s), totals, closing. */
function moneyBookTable(titleKey, data, params, ledgerFilter) {
    const rows = [
        { kind: 'group', depth: 0, cells: { narration: label('row.opening'), balance: balanceCell(data.opening) } },
        ...data.data.map((r) => ({
            kind: 'data',
            depth: 0,
            cells: {
                date: r.date,
                type: label(`voucherType.${r.type}`),
                number: r.number,
                particulars: r.counterLedgers.map((c) => c.name).join(', ') +
                    (r.counterLedgerCount > r.counterLedgers.length ? ` (+${r.counterLedgerCount - r.counterLedgers.length})` : ''),
                narration: r.narration,
                receipt: nonZero(r.receipt),
                payment: nonZero(r.payment),
                balance: balanceCell(r.balance),
            },
        })),
        { kind: 'total', depth: 0, cells: { narration: label('row.total'), receipt: data.totals.receipt, payment: data.totals.payment } },
        { kind: 'total', depth: 0, cells: { narration: label('row.closing'), balance: balanceCell(data.closing) } },
    ];
    return {
        titleKey,
        subtitle: { range: { from: params.dateFrom, to: params.dateTo }, filters: ledgerFilter },
        orientation: 'landscape',
        columns: [
            { key: 'date', labelKey: 'col.date', kind: 'date' },
            { key: 'type', labelKey: 'col.type', kind: 'text' },
            { key: 'number', labelKey: 'col.number', kind: 'text' },
            { key: 'particulars', labelKey: 'col.particulars', kind: 'text' },
            { key: 'narration', labelKey: 'col.narration', kind: 'text' },
            { key: 'receipt', labelKey: 'col.receipts', kind: 'money' },
            { key: 'payment', labelKey: 'col.payments', kind: 'money' },
            { key: 'balance', labelKey: 'col.balance', kind: 'balance' },
        ],
        rows,
    };
}
registerReport(defineReport({
    key: 'cash_book',
    params: cashBookQuery,
    run: async (ctx, params, _caller, opts) => {
        if (!opts?.export)
            return accountingReports.cashBankBook(acct(ctx), 'cash', params);
        const data = await accountingReports.cashBankBook(acct(ctx), 'cash', { ...params, ...EXPORT_PAGE });
        guardTotal(data.total);
        return data;
    },
    toTable: async (_ctx, data, params) => moneyBookTable('title.cash_book', data, params, params.ledgerId && data.ledgers[0]
        ? [{ labelKey: 'filter.ledger', value: data.ledgers[0].name }]
        : [{ labelKey: 'filter.ledger', valueKey: 'value.allCashLedgers' }]),
}));
registerReport(defineReport({
    key: 'bank_book',
    params: bankBookQuery,
    run: async (ctx, params, _caller, opts) => {
        if (!opts?.export)
            return accountingReports.cashBankBook(acct(ctx), 'bank', params);
        const data = await accountingReports.cashBankBook(acct(ctx), 'bank', { ...params, ...EXPORT_PAGE });
        guardTotal(data.total);
        return data;
    },
    toTable: async (_ctx, data, params) => moneyBookTable('title.bank_book', data, params, [{ labelKey: 'filter.ledger', value: data.ledgers[0]?.name ?? '' }]),
}));
// ------------------------------------------------------- journal register
registerReport(defineReport({
    key: 'journal_register',
    params: voucherRegisterQuery,
    run: async (ctx, params, _caller, opts) => {
        if (!opts?.export)
            return accountingReports.voucherRegister(acct(ctx), params);
        const data = await accountingReports.voucherRegister(acct(ctx), { ...params, ...EXPORT_PAGE });
        guardTotal(data.total);
        return data;
    },
    toTable: async (_ctx, data, params) => {
        const rows = [];
        for (const voucher of data.data) {
            const voided = voucher.status === 'voided';
            rows.push({
                kind: 'group',
                depth: 0,
                cells: { date: voucher.date, number: voucher.number, narration: voucher.narration, ledger: voided ? label('status.voided') : null },
            });
            for (const line of voucher.lines) {
                rows.push({ kind: 'data', depth: 1, cells: { ledger: line.ledgerName, debit: moneyOrBlank(line.debit), credit: moneyOrBlank(line.credit) } });
            }
            if (!voided)
                rows.push({ kind: 'subtotal', depth: 1, cells: { ledger: label('row.voucherTotal'), debit: voucher.total, credit: voucher.total } });
        }
        rows.push({ kind: 'total', depth: 0, cells: { ledger: label('row.total'), debit: data.totals.debit, credit: data.totals.credit } });
        return {
            titleKey: params.type === 'journal' ? 'title.journal_register' : 'title.voucher_register',
            subtitle: {
                range: { from: params.dateFrom, to: params.dateTo },
                filters: [
                    { labelKey: 'filter.voucherType', valueKey: `voucherType.${params.type}` },
                    ...(params.includeVoided ? [{ labelKey: 'filter.includeVoided', valueKey: 'value.yes' }] : []),
                ],
            },
            orientation: 'portrait',
            columns: [
                { key: 'date', labelKey: 'col.date', kind: 'date' },
                { key: 'number', labelKey: 'col.number', kind: 'text' },
                { key: 'ledger', labelKey: 'col.particulars', kind: 'text' },
                { key: 'narration', labelKey: 'col.narration', kind: 'text' },
                { key: 'debit', labelKey: 'col.debit', kind: 'money' },
                { key: 'credit', labelKey: 'col.credit', kind: 'money' },
            ],
            rows,
            footnoteKeys: params.includeVoided ? ['footnote.voidedExcluded'] : [],
        };
    },
}));
//# sourceMappingURL=reports.books.definitions.js.map