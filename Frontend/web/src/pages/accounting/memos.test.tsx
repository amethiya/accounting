import type { MemoDetail } from '@books/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';

import { MemoEntryPage, MemoPage, MemosPage } from './index.js';
import { onePage, renderModulePage } from '../../shared/testing/moduleTestUtils.js';

const ID = '00000000-0000-4000-8000-00000000000';
const line = (lineNo: number, name: string, debit: string, credit: string) => ({ lineNo, ledger: { id: `${ID}${lineNo}`, name, groupName: 'Expenses' }, debit, credit, narration: null, projectId: null, costCentreId: null });
const { lines, referenceDate, ...summary }: MemoDetail = { id: `${ID}9`, code: 'MEMO-00001', type: 'payment', status: 'open', date: '2026-06-01', remindOn: '2026-07-01', narration: 'Shop rent', reference: null, amount: '900.00', voucher: null, version: 1, referenceDate: null, lines: [line(1, 'Rent', '900.00', '0.00'), line(2, 'Cash', '0.00', '900.00')] };
const memo: MemoDetail = { ...summary, referenceDate, lines };
const permissions = ['accounting.view', 'accounting.create', 'accounting.edit'];

it('lists what is waiting', async () => {
  await renderModulePage(<MemosPage />, { permissions, api: { 'GET /accounting/memos': onePage([summary]) } });
  expect(await screen.findByText('MEMO-00001')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'New memo entry' })).toBeInTheDocument();
});

it('asks for a date and makes a draft voucher', async () => {
  const page = await renderModulePage(<MemoPage />, { permissions, path: `/accounting/memos/${memo.id}`, route: '/accounting/memos/:id', api: { [`GET /accounting/memos/${memo.id}`]: memo, [`POST /accounting/memos/${memo.id}/convert`]: memo } });
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Put in the books' }));
  await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Put in the books' }));
  await waitFor(() => expect(page.sent()).toHaveLength(1));
  expect(page.sent()[0]?.body).toMatchObject({ version: 1, date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
});

it('opens in the voucher form and is saved as a memo only', async () => {
  const page = await renderModulePage(<MemoEntryPage />, {
    permissions: [...permissions, 'accounting.approve'],
    path: `/accounting/memos/${memo.id}/edit`,
    route: '/accounting/memos/:id/edit',
    api: { [`GET /accounting/memos/${memo.id}`]: memo, [`PUT /accounting/memos/${memo.id}`]: memo, 'GET /masters/ledger-groups': onePage([]), 'GET /masters/cost-centres': onePage([]) },
  });
  const save = await screen.findByRole('button', { name: 'Save memo' });
  expect(screen.queryByRole('button', { name: /post/i })).not.toBeInTheDocument();
  await userEvent.setup().click(save);
  await waitFor(() => expect(page.sent()).toHaveLength(1));
  expect(page.sent()[0]).toMatchObject({ method: 'PUT', body: { type: 'payment', remindOn: '2026-07-01', version: 1, narration: 'Shop rent' } });
});
