import type { BankRuleResponse, StatementPartyResponse, StatementTxnResponse } from '@books/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { BankRulesPage } from './BankRulesPage.js';
import { TxnRuleChip, toApiFilter } from '../../entities/statement-txn/index.js';
import { AssignTxnsDialog } from '../../features/assign-statement-txns/index.js';
import { onePage, refusal, renderModulePage } from '../../shared/testing/moduleTestUtils.js';
import { ToastProvider } from '../../shared/ui/index.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const rule = (over: Partial<BankRuleResponse> = {}): BankRuleResponse => ({
  id: id(1), matchText: 'UPI RAMESH', direction: 'debit', bankAccount: null, amountMin: '10000.00', amountMax: '20000.00', status: 'active', statementParty: { id: id(2), name: 'Rent' },
  goesTo: { kind: 'ledger', id: id(3), name: 'Rent' }, filledCount: 4, lastFilledOn: '2026-12-05', createdAt: '2026-11-01T00:00:00.000Z', ...over,
});
const line = (over: Partial<StatementTxnResponse> = {}): StatementTxnResponse => ({
  id: id(10), uploadId: id(11), bankAccountId: id(12), bankAccountName: 'HDFC', seq: 1, page: 1, txnDate: '2026-12-05', narration: 'UPI/DR/512/RAMESH KUMAR/RENT', reference: null, debit: '15000.00', credit: null,
  runningBalance: null, direction: 'debit', confidence: '1.0000', lowConfidence: false, balanceMismatch: false, channel: 'upi', detectedPartyRaw: 'RAMESH KUMAR', detectedParty: null, assignedParty: null, assignedBy: null,
  assignedAt: null, filledByRule: null, side: 'purchase', sideSource: 'auto', duplicateOf: null, voucher: null, postedAt: null, createdAt: '2026-12-06T00:00:00.000Z', ...over,
});
const party: StatementPartyResponse = {
  id: id(2), name: 'Ramesh Kumar', origin: 'detected', status: 'active', mergedIntoId: null, linkedParty: null, linkSource: null, linkedLedger: { id: id(3), name: 'Rent', groupName: 'Indirect Expenses' },
  mastersMatches: [], sidesPresent: { purchase: true, sales: false }, aliases: [], unassignedCount: 1, assignedCount: 0, purchaseTotal: '0.00', salesTotal: '0.00', createdAt: '2026-12-06T00:00:00.000Z', updatedAt: '2026-12-06T00:00:00.000Z',
};
const edit = ['statement.view', 'statement.edit', 'masters.view'];
const base = { 'GET /masters/bank-accounts': onePage([]), 'GET /masters/ledgers': onePage([]), 'GET /masters/parties': onePage([]) };
const screenUnderTest = (
  <ToastProvider>
    <BankRulesPage />
  </ToastProvider>
);
afterEach(() => vi.unstubAllGlobals());

describe('the rules page', () => {
  it('says each rule in words', async () => {
    await renderModulePage(screenUnderTest, { permissions: ['statement.view'], api: { 'GET /statement/rules': { items: [rule(), rule({ id: id(4), matchText: 'OLD', goesTo: null, status: 'paused', filledCount: 0, lastFilledOn: null })] } } });
    expect(await screen.findByText('UPI RAMESH')).toBeInTheDocument();
    expect(screen.getAllByText(/^Money out, ₹10,000\.00 to ₹20,000\.00$/)).toHaveLength(2);
    expect(screen.getByText('4 lines, last on 05-12-2026')).toBeInTheDocument();
    expect(screen.getByText('No longer in use, change it')).toBeInTheDocument();
    for (const name of ['Add rule', 'Change', 'Pause', 'Delete', 'Fill waiting lines now']) expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
  });

  it('shows the matching lines before a rule is changed, and keeps where it goes', async () => {
    const page = await renderModulePage(screenUnderTest, {
      permissions: edit,
      api: {
        ...base,
        'GET /statement/rules': { items: [rule()] },
        'POST /statement/rules/preview': { count: 1, samples: [{ id: id(10), txnDate: '2026-12-05', narration: 'UPI RAMESH RENT', debit: '15000.00', credit: null }] },
        [`PUT /statement/rules/${id(1)}`]: { rule: rule(), filled: 1 },
      },
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Change' }));
    const form = within(await screen.findByRole('dialog'));
    expect(await form.findByText('1 waiting line matches')).toBeInTheDocument();
    const words = form.getByLabelText(/^Words on the bank line/);
    await user.clear(words);
    await user.type(words, 'ramesh rent');
    await user.click(form.getByRole('button', { name: 'Save rule' }));
    await waitFor(() => expect(page.sent().filter((r) => r.method === 'PUT')).toHaveLength(1));
    expect(page.sent().find((r) => r.method === 'PUT')!.body).toMatchObject({
      matchText: 'ramesh rent', direction: 'debit', bankAccountId: null, amountMin: '10000.00', amountMax: '20000.00', target: { kind: 'statement_party', id: id(2) }, applyNow: true,
    });
    expect(await screen.findByText('1 line filled in')).toBeInTheDocument();
  });

  it('will not save a rule without words or an account', async () => {
    const page = await renderModulePage(screenUnderTest, { permissions: edit, api: { ...base, 'GET /statement/rules': { items: [] } } });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Add rule' }));
    const form = within(await screen.findByRole('dialog'));
    await user.type(form.getByLabelText(/^Words on the bank line/), 'to');
    await user.click(form.getByRole('button', { name: 'Save rule' }));
    expect(await form.findByText('Type at least 3 letters or numbers to look for.')).toBeInTheDocument();
    expect(form.getByText('Choose an account.')).toBeInTheDocument();
    expect(page.sent()).toHaveLength(0);
  });

  it('pauses, fills waiting lines, and deletes after asking', async () => {
    const page = await renderModulePage(screenUnderTest, {
      permissions: edit,
      api: { 'GET /statement/rules': { items: [rule()] }, [`PATCH /statement/rules/${id(1)}`]: rule({ status: 'paused' }), 'POST /statement/rules/apply': { filled: 0 }, [`DELETE /statement/rules/${id(1)}`]: rule() },
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Pause' }));
    await user.click(screen.getByRole('button', { name: 'Fill waiting lines now' }));
    expect(await screen.findByText('No waiting line matches a rule')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    const ask = within(await screen.findByRole('alertdialog'));
    expect(page.sent().map((r) => r.method)).toEqual(['PATCH', 'POST']);
    await user.click(ask.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(page.sent().map((r) => r.method)).toEqual(['PATCH', 'POST', 'DELETE']));
    expect(page.sent()[0]!.body).toEqual({ status: 'paused' });
  });
});

describe('remember this for next time', () => {
  const dialog = <AssignTxnsDialog open onOpenChange={() => undefined} selection={{ mode: 'ids', ids: [id(10)] }} count={1} rows={[line()]} presetPartyId={id(2)} onAssigned={() => undefined} onStale={() => undefined} />;
  const api = { [`GET /statement/parties/${id(2)}`]: party, 'GET /statement/parties': onePage([party]) };

  it('sends nothing extra unless it is ticked', async () => {
    const page = await renderModulePage(dialog, { permissions: edit, api: { ...api, 'POST /statement/txns/assign': { count: 1 } } });
    await screen.findByText(/Settled to ledger/);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Add against party' }));
    await waitFor(() => expect(page.sent()).toHaveLength(1));
    expect(page.sent()[0]!.body).not.toHaveProperty('remember');
  });

  it('suggests the name on the line and remembers which way the money went', async () => {
    const page = await renderModulePage(dialog, { permissions: edit, api: { ...api, 'POST /statement/txns/assign': { count: 1 } } });
    const user = userEvent.setup();
    await screen.findByText(/Settled to ledger/);
    await user.click(screen.getByLabelText('Remember this for next time'));
    expect(screen.getByLabelText(/^Words on the bank line/)).toHaveValue('RAMESH KUMAR');
    await user.click(screen.getByRole('button', { name: 'Add against party' }));
    await waitFor(() => expect(page.sent()).toHaveLength(1));
    expect(page.sent()[0]!.body).toMatchObject({ partyId: id(2), remember: { matchText: 'RAMESH KUMAR', direction: 'debit' } });
  });

  it('names the other rule when the words are already taken', async () => {
    await renderModulePage(dialog, {
      permissions: edit,
      api: { ...api, 'POST /statement/txns/assign': () => refusal(409, 'CONFLICT', 'STATEMENT_RULE_EXISTS', { params: { matchText: 'RAMESH KUMAR', goesTo: 'Salary' }, fields: { 'remember.matchText': ['x'] } }) },
    });
    const user = userEvent.setup();
    await screen.findByText(/Settled to ledger/);
    await user.click(screen.getByLabelText('Remember this for next time'));
    await user.click(screen.getByRole('button', { name: 'Add against party' }));
    expect(await screen.findByText(/already sends lines to Salary/)).toBeInTheDocument();
  });
});

it('marks a line that a rule filled in, and lists only those', async () => {
  await renderModulePage(<TxnRuleChip txn={line({ filledByRule: { id: id(1), matchText: 'UPI RAMESH' } })} />, { permissions: [], api: {} });
  expect(await screen.findByText('Rule: UPI RAMESH')).toBeInTheDocument();
  expect(toApiFilter('all', '', { filledBy: 'rule' })).toEqual({ assignment: 'all', filledBy: 'rule' });
});
