import { computeBrs, } from '@books/shared';
import { Decimal } from 'decimal.js';
import * as docRepo from './banking.documents.repository.js';
import * as docService from './banking.documents.service.js';
import { autoMatch } from './banking.reconciliation.match.js';
import * as repo from './banking.reconciliation.repository.js';
import { evaluateStale } from './banking.reconciliation.stale.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import * as accountingService from '../accounting/accounting.service.js';
import { recordOn } from '../audit/audit.service.js';
import * as mastersService from '../masters/masters.service.js';
import * as statementService from '../statement/statement.service.js';
/**
 * T-1607: bank reconciliation reads and the entry from a statement line. Runs in the caller's transaction through
 * `ctx.client` and never begins, commits or rolls back. Vouchers are read through accounting's service, statement lines
 * through the statement service, bank accounts through masters (HANDOFF section 3.1); only `bank_recon_*` rows and
 * banking's own documents are read here directly.
 *
 * The reconcile actions (confirm an auto-match, match by hand, give a book entry a bank date, undo) are built on the
 * recommended Q-BNK-01 A: the route needs `banking.edit` and the service also needs `statement.approve` (T-0803 D6 pattern).
 * The post hook that reconciles an entry on posting is in `banking.reconciliation.hook.ts`.
 */
const LIST_CAP = 2000;
const ZERO = new Decimal(0);
const money = (v) => new Decimal(v).toFixed(2);
const cut = (v, max) => {
    if (v === null)
        return null;
    const t = v.trim();
    return t.length === 0 ? null : t.slice(0, max);
};
const accountInvalid = () => new AppError('BANKING_RECON_ACCOUNT_INVALID');
/** An active bank account of THIS company that has a ledger; anything else (unknown, another company's, inactive) is `BANKING_RECON_ACCOUNT_INVALID`. */
export async function resolveAccount(ctx, bankAccountId) {
    let row;
    try {
        row = await mastersService.getBankAccount(ctx.client, ctx.companyId, bankAccountId);
    }
    catch (err) {
        if (err instanceof AppError && err.reason === 'MASTERS_BANK_ACCOUNT_NOT_FOUND')
            throw accountInvalid();
        throw err;
    }
    if (row.status !== 'active' || !row.ledgerId)
        throw accountInvalid();
    const [ledger] = await mastersService.listReportLedgers(ctx.client, ctx.companyId, [row.ledgerId]);
    return { id: row.id, name: row.name, bankName: row.bankName, accountNumberLast4: row.accountNumber.slice(-4), ledgerId: row.ledgerId, ledgerName: ledger?.name ?? row.name };
}
async function loadState(ctx, account, asOf) {
    const nets = await accountingService.listLedgerVoucherNets(ctx, account.ledgerId, { to: asOf });
    const lines = await statementService.listTxnsForReconciliation(ctx.client, ctx.companyId, account.id, { to: asOf });
    const entries = await repo.listLiveEntries(ctx.client, ctx.companyId, account.id);
    const stale = await evaluateStale(ctx, entries);
    const reconciledVouchers = new Set();
    const reconciledTxns = new Set();
    for (const e of entries) {
        if (stale.has(e.matchId) || e.clearedOn > asOf)
            continue;
        if (e.voucherId)
            reconciledVouchers.add(e.voucherId);
        if (e.txnId)
            reconciledTxns.add(e.txnId);
    }
    const netIds = new Set(nets.map((n) => n.voucherId));
    const implicit = new Map();
    for (const l of lines)
        if (l.voucherId && netIds.has(l.voucherId))
            implicit.set(l.txnId, l.voucherId);
    const implicitVouchers = new Set(implicit.values());
    return {
        account,
        asOf,
        nets,
        lines,
        entries,
        stale,
        unmatchedBook: nets.filter((n) => !reconciledVouchers.has(n.voucherId) && !implicitVouchers.has(n.voucherId)),
        unmatchedStatement: lines.filter((l) => !reconciledTxns.has(l.txnId) && !implicit.has(l.txnId)),
        implicit,
    };
}
/** Banking enrichment of book entries (cheque number, instrument reference, document) and the posted-voucher numbers of lines, batched. */
async function viewsFor(ctx, nets, lines) {
    const docs = new Map((await repo.listDocumentsByVoucherIds(ctx.client, ctx.companyId, nets.map((n) => n.voucherId))).map((d) => [d.voucherId, d]));
    const postedIds = [...new Set(lines.flatMap((l) => (l.voucherId ? [l.voucherId] : [])))];
    const numbers = new Map((postedIds.length > 0 ? await accountingService.getVoucherRefs(ctx.client, ctx.companyId, postedIds) : []).map((r) => [r.id, r.number ?? '']));
    return {
        book: (n) => {
            const d = docs.get(n.voucherId);
            return {
                voucherId: n.voucherId,
                number: n.number ?? '',
                type: n.type,
                date: n.date,
                reference: n.reference,
                narration: n.narration,
                amount: money(n.amount),
                chequeNumber: d?.chequeNumber ?? null,
                instrumentReference: d?.instrumentReference ?? null,
                document: d ? { id: d.documentId, docType: d.docType } : null,
                sourceModule: n.sourceModule,
            };
        },
        line: (l) => ({
            txnId: l.txnId,
            date: l.date,
            narration: l.narration,
            reference: l.reference,
            amount: l.amount,
            runningBalance: l.runningBalance,
            uploadId: l.uploadId,
            postedVoucher: l.voucherId ? { id: l.voucherId, number: numbers.get(l.voucherId) ?? '' } : null,
        }),
    };
}
const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
function brsOf(state, views, statementClosing, bookBalance) {
    const sum = (items, sign) => items.reduce((s, i) => s.plus(new Decimal(i.amount).times(sign)), ZERO);
    const books = state.unmatchedBook.map(views.book).sort(byDate);
    const lines = state.unmatchedStatement.map(views.line).sort(byDate);
    const bookIn = books.filter((b) => new Decimal(b.amount).gt(0));
    const bookOut = books.filter((b) => new Decimal(b.amount).lt(0));
    const lineIn = lines.filter((l) => new Decimal(l.amount).gt(0));
    const lineOut = lines.filter((l) => new Decimal(l.amount).lt(0));
    const r = computeBrs({
        bookBalance,
        unreconciledBookIn: money(sum(bookIn, 1)),
        unreconciledBookOut: money(sum(bookOut, -1)),
        statementOnlyIn: money(sum(lineIn, 1)),
        statementOnlyOut: money(sum(lineOut, -1)),
        statementClosing,
    });
    return {
        asOf: state.asOf,
        bookBalance: r.bookBalance,
        addChequesNotPresented: { total: r.addChequesNotPresented, items: bookOut },
        lessDepositsNotCredited: { total: r.lessDepositsNotCredited, items: bookIn },
        addBankCreditsNotInBooks: { total: r.addBankCreditsNotInBooks, items: lineIn },
        lessBankDebitsNotInBooks: { total: r.lessBankDebitsNotInBooks, items: lineOut },
        computedBankBalance: r.computedBankBalance,
        statementClosing: r.statementClosing,
        difference: r.difference,
        statementClosingUnknown: r.statementClosing === null,
    };
}
async function brsFor(ctx, state, views) {
    const bookBalance = await accountingService.getLedgerClosingBalance(ctx, state.account.ledgerId, state.asOf);
    const closing = await statementService.getStatementClosing(ctx.client, ctx.companyId, state.account.id, state.asOf);
    return brsOf(state, views, closing, bookBalance);
}
async function resolveAsOf(ctx, asOf) {
    return asOf ?? (await docRepo.today(ctx.client));
}
// ----------------------------------------------------------------- #7 BRS
export async function getBrs(ctx, bankAccountId, asOf) {
    const account = await resolveAccount(ctx, bankAccountId);
    const state = await loadState(ctx, account, await resolveAsOf(ctx, asOf));
    const views = await viewsFor(ctx, state.unmatchedBook, state.unmatchedStatement);
    return brsFor(ctx, state, views);
}
// ------------------------------------------------------------ #2 workspace
function accountRow(account, state, latestStatementDate, lastClearedOn) {
    return {
        bankAccount: { id: account.id, name: account.name, bankName: account.bankName, accountNumberLast4: account.accountNumberLast4 },
        ledger: { id: account.ledgerId, name: account.ledgerName },
        latestStatementDate,
        lastClearedOn,
        unreconciledBookCount: state.unmatchedBook.length,
        unreconciledStatementCount: state.unmatchedStatement.length,
    };
}
/** Match views for these live matches, in the order given. Entries whose voucher or line can no longer be read (a stale match) are rebuilt from the snapshot. */
async function matchViews(ctx, state, matchIds) {
    if (matchIds.length === 0)
        return [];
    const wanted = new Set(matchIds);
    const mine = state.entries.filter((e) => wanted.has(e.matchId));
    const netsById = new Map(state.nets.map((n) => [n.voucherId, n]));
    const missingVouchers = [...new Set(mine.flatMap((e) => (e.voucherId && !netsById.has(e.voucherId) ? [e.voucherId] : [])))];
    for (const n of await accountingService.listLedgerVoucherNets(ctx, state.account.ledgerId, { voucherIds: missingVouchers }))
        netsById.set(n.voucherId, n);
    const linesById = new Map(state.lines.map((l) => [l.txnId, l]));
    const missingLines = [...new Set(mine.flatMap((e) => (e.txnId && !linesById.has(e.txnId) ? [e.txnId] : [])))];
    for (const l of await statementService.listTxnsForReconciliation(ctx.client, ctx.companyId, state.account.id, { txnIds: missingLines }))
        linesById.set(l.txnId, l);
    // Snapshot fallbacks for entries that can no longer be read.
    const gone = mine.filter((e) => e.voucherId && !netsById.has(e.voucherId));
    const goneRefs = new Map((gone.length > 0 ? await accountingService.getVoucherRefs(ctx.client, ctx.companyId, gone.map((e) => e.voucherId)) : []).map((r) => [r.id, r]));
    const views = await viewsFor(ctx, [...netsById.values()], [...linesById.values()]);
    const names = await docRepo.listUserNames(ctx.client, mine.map((e) => e.createdBy));
    return matchIds.map((id) => {
        const entries = mine.filter((e) => e.matchId === id);
        const head = entries[0];
        const book = entries
            .filter((e) => e.kind === 'book')
            .map((e) => {
            const net = netsById.get(e.voucherId);
            if (net)
                return views.book(net);
            const ref = goneRefs.get(e.voucherId);
            return {
                voucherId: e.voucherId,
                number: ref?.number ?? '',
                type: ref?.type ?? '',
                date: head.clearedOn,
                reference: null,
                narration: null,
                amount: money(e.amount),
                chequeNumber: null,
                instrumentReference: null,
                document: null,
                sourceModule: null,
            };
        });
        const statement = entries
            .filter((e) => e.kind === 'statement')
            .map((e) => {
            const line = linesById.get(e.txnId);
            return line
                ? views.line(line)
                : { txnId: e.txnId, date: head.clearedOn, narration: null, reference: null, amount: money(e.amount), runningBalance: null, uploadId: '00000000-0000-0000-0000-000000000000', postedVoucher: null };
        });
        const reason = state.stale.get(id) ?? null;
        return {
            id,
            method: head.method,
            clearedOn: head.clearedOn,
            bookEntries: book,
            statementLines: statement,
            createdBy: names.has(head.createdBy) ? { id: head.createdBy, name: names.get(head.createdBy) } : null,
            createdAt: head.createdAt,
            stale: reason !== null,
            staleReason: reason,
        };
    });
}
export async function getWorkspace(ctx, bankAccountId, query) {
    const account = await resolveAccount(ctx, bankAccountId);
    const asOf = await resolveAsOf(ctx, query.asOf);
    const from = query.from ?? `${asOf.slice(0, 7)}-01`;
    const state = await loadState(ctx, account, asOf);
    const views = await viewsFor(ctx, state.unmatchedBook, state.unmatchedStatement);
    const brs = await brsFor(ctx, state, views);
    const latest = (await statementService.getLatestStatementDates(ctx.client, ctx.companyId, [account.id])).get(account.id) ?? null;
    const lastCleared = (await repo.listLastClearedOn(ctx.client, ctx.companyId, [account.id])).get(account.id) ?? null;
    const explicitIds = [...new Set(state.entries.filter((e) => !state.stale.has(e.matchId) && e.clearedOn >= from && e.clearedOn <= asOf).map((e) => e.matchId))];
    const explicit = [...(await matchViews(ctx, state, explicitIds))];
    // Implicit matches (D3 a): a line the statement engine posted is matched to its own voucher.
    const netsById = new Map(state.nets.map((n) => [n.voucherId, n]));
    const implicitViews = await viewsFor(ctx, [...state.implicit.values()].map((v) => netsById.get(v)), state.lines.filter((l) => state.implicit.has(l.txnId)));
    const implicit = state.lines
        .filter((l) => state.implicit.has(l.txnId) && l.date >= from && l.date <= asOf)
        .map((l) => ({
        id: l.txnId,
        method: 'statement_posting',
        clearedOn: l.date,
        bookEntries: [implicitViews.book(netsById.get(state.implicit.get(l.txnId)))],
        statementLines: [implicitViews.line(l)],
        createdBy: null,
        createdAt: null,
        stale: false,
        staleReason: null,
    }));
    const matchedAll = [...explicit, ...implicit].sort((a, b) => (a.clearedOn < b.clearedOn ? 1 : a.clearedOn > b.clearedOn ? -1 : 0));
    const attentionIds = [...new Set(state.entries.filter((e) => state.stale.has(e.matchId)).map((e) => e.matchId))];
    const needsAttention = await matchViews(ctx, state, attentionIds);
    const unmatchedBook = state.unmatchedBook.map(views.book).sort(byDate);
    const unmatchedStatement = state.unmatchedStatement.map(views.line).sort(byDate);
    return {
        account: accountRow(account, state, latest, lastCleared),
        asOf,
        brs,
        unmatchedBook: unmatchedBook.slice(0, LIST_CAP),
        unmatchedStatement: unmatchedStatement.slice(0, LIST_CAP),
        matched: matchedAll.slice(0, LIST_CAP),
        needsAttention: needsAttention.slice(0, LIST_CAP),
        truncated: { unmatchedBook: unmatchedBook.length > LIST_CAP, unmatchedStatement: unmatchedStatement.length > LIST_CAP, matched: matchedAll.length > LIST_CAP },
    };
}
// ------------------------------------------------------------- #1 accounts
export async function listAccounts(ctx) {
    const page = await mastersService.listBankAccounts(ctx.client, ctx.companyId, { status: 'active', page: 1, pageSize: 200, sort: 'name:asc' });
    const today = await docRepo.today(ctx.client);
    const withLedger = page.data.filter((a) => a.ledgerId !== null);
    const ids = withLedger.map((a) => a.id);
    const latest = await statementService.getLatestStatementDates(ctx.client, ctx.companyId, ids);
    const cleared = await repo.listLastClearedOn(ctx.client, ctx.companyId, ids);
    const items = [];
    for (const a of withLedger) {
        const account = await resolveAccount(ctx, a.id);
        const state = await loadState(ctx, account, today);
        items.push(accountRow(account, state, latest.get(a.id) ?? null, cleared.get(a.id) ?? null));
    }
    return { items };
}
// ---------------------------------------------------- #3 auto-match proposal
/** D10: reconciling needs `statement.approve` on top of the route's `banking.edit`, checked against the admitting permission set. Fail-closed. */
function requireReconcileKey(ctx) {
    if (!ctx.permissions.has('statement.approve'))
        throw new AppError('RBAC_PERMISSION_MISSING', { permission: 'statement.approve' });
}
/**
 * D4: the proposal (a read). Nothing is written. The `token` is what the confirmation (#4) must reproduce.
 */
export async function previewAutoMatch(ctx, bankAccountId, asOf) {
    requireReconcileKey(ctx);
    const account = await resolveAccount(ctx, bankAccountId);
    return proposalFor(ctx, await loadState(ctx, account, asOf));
}
async function proposalFor(ctx, state) {
    // An entry in any live match (even one cleared after `asOf`, or a stale one awaiting undo) is held and never proposed.
    const heldVouchers = new Set(state.entries.flatMap((e) => (e.voucherId ? [e.voucherId] : [])));
    const heldTxns = new Set(state.entries.flatMap((e) => (e.txnId ? [e.txnId] : [])));
    const freeBook = state.unmatchedBook.filter((n) => !heldVouchers.has(n.voucherId));
    const freeLines = state.unmatchedStatement.filter((l) => !heldTxns.has(l.txnId));
    const views = await viewsFor(ctx, freeBook, freeLines);
    const bookViews = new Map(freeBook.map((n) => [n.voucherId, views.book(n)]));
    const lineViews = new Map(freeLines.map((l) => [l.txnId, views.line(l)]));
    const books = freeBook.map((n) => {
        const v = bookViews.get(n.voucherId);
        return { voucherId: n.voucherId, date: n.date, amount: v.amount, references: [v.chequeNumber, v.instrumentReference, n.reference] };
    });
    const lines = freeLines.map((l) => ({ txnId: l.txnId, date: l.date, amount: l.amount, reference: l.reference, narration: l.narration }));
    const result = autoMatch(books, lines);
    return {
        proposals: result.proposals.map((p) => ({ ...p, book: bookViews.get(p.voucherId), line: lineViews.get(p.txnId) })),
        ambiguousCount: result.ambiguousCount,
        token: result.token,
    };
}
// ----------------------------------------------- #4 confirm the auto-match
const AUTO_MAX = 2000;
async function audit(ctx, action, entityId, summary) {
    await recordOn(ctx.client, { action, scopeType: 'company', scopeId: ctx.companyId, companyId: ctx.companyId, entityType: 'bank_recon_match', entityId, summary }, { userId: ctx.actor.userId, ...(ctx.actor.ip ? { ip: ctx.actor.ip } : {}), ...(ctx.actor.requestId ? { requestId: ctx.actor.requestId } : {}) });
}
/**
 * D5: confirm. The proposal is recomputed after the account lock; a different token or count means the user did not see
 * what would be written, so nothing is. One `auto` match per pair, `cleared_on` = the statement line's date.
 */
export async function confirmAutoMatch(ctx, bankAccountId, body) {
    requireReconcileKey(ctx);
    const account = await resolveAccount(ctx, bankAccountId);
    await repo.lockAccount(ctx.client, ctx.companyId, account.id);
    const state = await loadState(ctx, account, body.asOf);
    const proposal = await proposalFor(ctx, state);
    if (proposal.token !== body.expected.token || proposal.proposals.length !== body.expected.count)
        throw new AppError('BANKING_RECON_SELECTION_CHANGED');
    if (proposal.proposals.length > AUTO_MAX)
        throw new AppError('BANKING_RECON_SELECTION_CHANGED');
    // Lock the lines so the statement engine cannot post one while it is being matched.
    await statementService.listTxnsForReconciliation(ctx.client, ctx.companyId, account.id, { txnIds: proposal.proposals.map((p) => p.txnId), lock: true });
    const ids = [];
    for (const p of proposal.proposals) {
        const id = await repo.insertMatch(ctx.client, ctx.companyId, { bankAccountId: account.id, method: 'auto', clearedOn: p.line.date, bookTotal: p.book.amount, statementTotal: p.line.amount, createdBy: ctx.actor.userId }, [
            { kind: 'book', voucherId: p.voucherId, txnId: null, amount: p.book.amount },
            { kind: 'statement', voucherId: null, txnId: p.txnId, amount: p.line.amount },
        ]);
        ids.push(id);
    }
    if (ids.length > 0)
        await audit(ctx, AUDIT_ACTIONS.BANKING_RECON_AUTO_MATCHED, ids[0], { bankAccountId: account.id, count: ids.length, asOf: body.asOf, matchIds: ids });
    const fresh = await loadState(ctx, account, '9999-12-31');
    return { created: ids.length, matches: await matchViews(ctx, fresh, ids) };
}
// ------------------------------------------------------------ #5 manual match
/** D6: one match of any mix of book entries and statement lines (totals must agree), or book entries given a bank date by hand (Q-BNK-16 A). */
export async function createManualMatch(ctx, bankAccountId, body) {
    requireReconcileKey(ctx);
    const account = await resolveAccount(ctx, bankAccountId);
    await repo.lockAccount(ctx.client, ctx.companyId, account.id);
    const invalid = (reason, id) => new AppError('BANKING_RECON_ENTRY_INVALID', { reason, id });
    if (new Set(body.voucherIds).size !== body.voucherIds.length)
        throw invalid('duplicate_line', body.voucherIds.find((v, i) => body.voucherIds.indexOf(v) !== i));
    if (new Set(body.txnIds).size !== body.txnIds.length)
        throw invalid('duplicate_line', body.txnIds.find((v, i) => body.txnIds.indexOf(v) !== i));
    const nets = new Map((await accountingService.listLedgerVoucherNets(ctx, account.ledgerId, { voucherIds: body.voucherIds })).map((n) => [n.voucherId, n]));
    const lines = new Map((await statementService.listTxnsForReconciliation(ctx.client, ctx.companyId, account.id, { txnIds: body.txnIds, lock: true })).map((l) => [l.txnId, l]));
    for (const id of body.voucherIds) {
        if (nets.has(id))
            continue;
        const [ref] = await accountingService.getVoucherRefs(ctx.client, ctx.companyId, [id]);
        if (!ref)
            throw invalid('not_found', id);
        throw invalid(ref.status === 'posted' ? 'other_account' : 'not_posted', id);
    }
    for (const id of body.txnIds)
        if (!lines.has(id))
            throw invalid('not_found', id);
    // Already reconciled: any live match (stale ones too, until undone) or implicit statement posting.
    const state = await loadState(ctx, account, '9999-12-31');
    const heldVouchers = new Map(state.entries.flatMap((e) => (e.voucherId ? [[e.voucherId, e.matchId]] : [])));
    const heldTxns = new Map(state.entries.flatMap((e) => (e.txnId ? [[e.txnId, e.matchId]] : [])));
    const implicitVouchers = new Set(state.implicit.values());
    for (const id of body.voucherIds) {
        if (heldVouchers.has(id))
            throw new AppError('BANKING_RECON_ALREADY_MATCHED', { id: heldVouchers.get(id) });
        if (implicitVouchers.has(id))
            throw new AppError('BANKING_RECON_ALREADY_MATCHED', { id });
    }
    for (const id of body.txnIds) {
        if (heldTxns.has(id))
            throw new AppError('BANKING_RECON_ALREADY_MATCHED', { id: heldTxns.get(id) });
        if (lines.get(id).voucherId !== null)
            throw new AppError('BANKING_RECON_ALREADY_MATCHED', { id });
    }
    const bookTotal = body.voucherIds.reduce((t, id) => t.plus(nets.get(id).amount), ZERO);
    let clearedOn;
    let method;
    let statementTotal = null;
    if (body.txnIds.length > 0) {
        statementTotal = body.txnIds.reduce((t, id) => t.plus(lines.get(id).amount), ZERO);
        if (!bookTotal.eq(statementTotal))
            throw new AppError('BANKING_RECON_UNBALANCED', { bookTotal: bookTotal.toFixed(2), statementTotal: statementTotal.toFixed(2) });
        clearedOn = body.txnIds.map((id) => lines.get(id).date).sort().at(-1);
        method = 'manual';
    }
    else {
        const dateError = () => new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { clearedOn: [{ code: 'DATE_RANGE_INVALID' }] } });
        if (!body.clearedOn)
            throw dateError();
        const latestBook = body.voucherIds.map((id) => nets.get(id).date).sort().at(-1);
        if (body.clearedOn < latestBook || body.clearedOn > (await docRepo.today(ctx.client)))
            throw dateError();
        clearedOn = body.clearedOn;
        method = 'manual_date';
    }
    const matchId = await repo.insertMatch(ctx.client, ctx.companyId, { bankAccountId: account.id, method, clearedOn, bookTotal: bookTotal.toFixed(2), statementTotal: statementTotal ? statementTotal.toFixed(2) : null, createdBy: ctx.actor.userId }, [
        ...body.voucherIds.map((id) => ({ kind: 'book', voucherId: id, txnId: null, amount: new Decimal(nets.get(id).amount).toFixed(2) })),
        ...body.txnIds.map((id) => ({ kind: 'statement', voucherId: null, txnId: id, amount: new Decimal(lines.get(id).amount).toFixed(2) })),
    ]);
    await audit(ctx, AUDIT_ACTIONS.BANKING_RECON_MATCHED, matchId, { method, bankAccountId: account.id, voucherIds: body.voucherIds, txnIds: body.txnIds, bookTotal: bookTotal.toFixed(2), clearedOn });
    const fresh = await loadState(ctx, account, '9999-12-31');
    return { match: (await matchViews(ctx, fresh, [matchId]))[0] };
}
// ----------------------------------------------------------------- #6 undo
export async function undoMatch(ctx, bankAccountId, matchId, reason) {
    requireReconcileKey(ctx);
    const account = await resolveAccount(ctx, bankAccountId);
    await repo.lockAccount(ctx.client, ctx.companyId, account.id);
    const found = await repo.findMatchForUpdate(ctx.client, ctx.companyId, account.id, matchId);
    if (!found)
        throw new AppError('BANKING_RECON_MATCH_NOT_FOUND');
    if (found.status !== 'live')
        throw new AppError('BANKING_STATE_INVALID', { status: found.status, action: 'undone' });
    // The view is built before the entries stop being live, so the response still shows what was un-matched.
    const state = await loadState(ctx, account, '9999-12-31');
    const match = (await matchViews(ctx, state, [matchId]))[0];
    await repo.markUndone(ctx.client, ctx.companyId, matchId, ctx.actor.userId, reason ?? null);
    await audit(ctx, AUDIT_ACTIONS.BANKING_RECON_UNDONE, matchId, { bankAccountId: account.id, method: found.method, clearedOn: found.clearedOn, ...(reason ? { reason } : {}) });
    return { match };
}
// ------------------------------------------------- #8 entry from a statement line
/** D9: channel to instrument. A cheque needs a 1 to 10 digit reference to carry a cheque number; otherwise it is a bank transfer. */
export function instrumentForLine(channel, reference) {
    switch (channel) {
        case 'upi':
            return { instrument: 'upi', chequeNumber: null };
        case 'neft':
        case 'rtgs':
        case 'imps':
            return { instrument: 'bank_transfer', chequeNumber: null };
        case 'cash':
            return { instrument: 'cash', chequeNumber: null };
        case 'cheque': {
            const ref = reference?.trim() ?? '';
            return /^[0-9]{1,10}$/.test(ref) ? { instrument: 'cheque', chequeNumber: ref } : { instrument: 'bank_transfer', chequeNumber: null };
        }
        default:
            return { instrument: 'other', chequeNumber: null };
    }
}
/**
 * D9: a draft receipt (credit line) or payment (debit line) from an unreconciled, not statement-posted statement line. The
 * line is locked, so it cannot be posted by the statement engine or matched while this runs. Posting (by the caller, with
 * `banking.approve`) reconciles the entry with the line through the post hook. Returns the new draft's id and type.
 */
export async function createEntryFromLine(ctx, bankAccountId, txnId, body) {
    const account = await resolveAccount(ctx, bankAccountId);
    await repo.lockAccount(ctx.client, ctx.companyId, account.id);
    const [line] = await statementService.listTxnsForReconciliation(ctx.client, ctx.companyId, account.id, { txnIds: [txnId], lock: true });
    const invalid = (reason) => new AppError('BANKING_RECON_ENTRY_INVALID', { reason, id: txnId });
    if (!line)
        throw invalid('not_found');
    if (line.voucherId !== null)
        throw invalid('statement_posted');
    const [held] = await repo.listLiveMatchedTxnIds(ctx.client, ctx.companyId, [txnId]);
    if (held) {
        const live = (await repo.listLiveEntries(ctx.client, ctx.companyId, account.id)).find((e) => e.txnId === txnId);
        throw new AppError('BANKING_RECON_ALREADY_MATCHED', { id: live?.matchId ?? txnId });
    }
    if ((await repo.findOpenDocumentForTxn(ctx.client, ctx.companyId, txnId)) !== null)
        throw invalid('entry_exists');
    const signed = new Decimal(line.amount);
    if (signed.isZero())
        throw invalid('not_found');
    const docType = signed.gt(0) ? 'receipt' : 'payment';
    const { instrument, chequeNumber } = instrumentForLine(line.channel, line.reference);
    const created = await docService.createDraft(ctx, docType, {
        date: line.date,
        cashBankLedgerId: account.ledgerId,
        counterparty: body.counterparty,
        amount: signed.abs().toFixed(2),
        instrument,
        ...(cut(line.reference, 40) ? { instrumentReference: cut(line.reference, 40) } : {}),
        ...(chequeNumber ? { cheque: { number: chequeNumber, date: line.date } } : {}),
        ...((body.narration ?? cut(line.narration, 1000)) ? { narration: (body.narration ?? cut(line.narration, 1000)) } : {}),
        ...(body.allocations ? { allocations: body.allocations } : {}),
    }, { origin: 'statement', statementTxnId: txnId });
    return { id: created.id, docType };
}
//# sourceMappingURL=banking.reconciliation.service.js.map