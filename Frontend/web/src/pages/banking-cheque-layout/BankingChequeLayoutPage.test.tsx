import { DEFAULT_CHEQUE_LAYOUT } from '@books/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';

import { BankingChequeLayoutPage } from './BankingChequeLayoutPage.js';
import { renderModulePage } from '../../shared/testing/moduleTestUtils.js';

const BANK = '11111111-1111-4111-8111-111111111111';
const LEDGER = '22222222-2222-4222-8222-222222222222';
const defaults = { cashBankLedgers: [{ id: LEDGER, name: 'HDFC', kind: 'bank', bankAccount: { id: BANK, name: 'HDFC Current', accountNumberLast4: '5678' } }], defaultReceiptLedger: null, defaultPaymentLedger: null, counterpartyLedgers: [] };
const LAYOUT = `/banking/cheque-layouts/${BANK}`;
const api = {
  'GET /banking/defaults': defaults,
  [`GET ${LAYOUT}`]: { bankAccountId: BANK, layout: DEFAULT_CHEQUE_LAYOUT, saved: false },
  [`PUT ${LAYOUT}`]: { bankAccountId: BANK, layout: { ...DEFAULT_CHEQUE_LAYOUT, width: 210 }, saved: true },
};

it('saves the positions typed, and refuses one that is off the cheque', async () => {
  const page = await renderModulePage(<BankingChequeLayoutPage />, { permissions: ['banking.view', 'banking.edit', 'banking.print'], api });
  const width = await screen.findAllByLabelText('Width');
  const save = screen.getByRole('button', { name: 'Save layout' });
  fireEvent.change(width[0]!, { target: { value: '5' } });
  expect(save).toBeDisabled();
  expect(screen.getByText('Check this number')).toBeInTheDocument();
  fireEvent.change(width[0]!, { target: { value: '210' } });
  fireEvent.click(save);
  await waitFor(() => expect(page.sent().find((r) => r.method === 'PUT')?.body).toEqual({ layout: { ...DEFAULT_CHEQUE_LAYOUT, width: 210 } }));
  expect(screen.getByRole('img', { name: /sample cheque/i })).toBeInTheDocument();
});

it('only shows the numbers to someone who may not change them', async () => {
  await renderModulePage(<BankingChequeLayoutPage />, { permissions: ['banking.view'], api });
  expect((await screen.findAllByLabelText('Width'))[0]).toBeDisabled();
  expect(screen.queryByRole('button', { name: 'Save layout' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Print a trial page' })).toBeNull();
});
