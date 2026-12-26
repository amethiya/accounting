import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { PrintChequeAction } from './PrintChequeAction.js';
import { renderModulePage } from '../../../shared/testing/moduleTestUtils.js';

const DOC = '33333333-3333-4333-8333-333333333333';
const PATH = `/banking/cheques/${DOC}/print`;
const info = (over: object = {}) => ({ chequeNumber: '000123', date: '2026-04-02', amount: '12500.00', words: 'Twelve Thousand Five Hundred Only', payee: 'Mehta Steel', bankAccount: { id: '11111111-1111-4111-8111-111111111111', name: 'HDFC Current' }, layoutSaved: true, prints: [], ...over });

beforeEach(() => {
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined }));
});
afterEach(() => vi.unstubAllGlobals());

it('prints with the name as changed', async () => {
  const page = await renderModulePage(<PrintChequeAction documentId={DOC} />, { permissions: ['banking.print'], api: { [`GET ${PATH}`]: info(), [`POST ${PATH}`]: new Response(new Blob(['%PDF-']), { status: 200 }) } });
  fireEvent.click(screen.getByRole('button', { name: 'Print cheque' }));
  const payee = await screen.findByDisplayValue('Mehta Steel');
  fireEvent.change(payee, { target: { value: 'Mehta Steel LLP' } });
  fireEvent.click(screen.getByLabelText(/A\/C payee only/));
  fireEvent.click(screen.getAllByRole('button', { name: 'Print cheque' }).at(-1)!);
  await waitFor(() => expect(page.sent().find((r) => r.method === 'POST')?.body).toEqual({ payee: 'Mehta Steel LLP', accountPayee: false }));
});

it('warns when the cheque was printed before and when the bank has no layout', async () => {
  await renderModulePage(<PrintChequeAction documentId={DOC} />, { permissions: ['banking.print'], api: { [`GET ${PATH}`]: info({ layoutSaved: false, prints: [{ at: '2026-04-02T08:00:00.000Z', by: 'Asha', payee: 'Mehta Steel' }] }) } });
  fireEvent.click(screen.getByRole('button', { name: 'Print cheque' }));
  expect(await screen.findByText(/Already printed on .* by Asha/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Set up the cheque layout' })).toHaveAttribute('href', '/banking/cheque-layout?account=11111111-1111-4111-8111-111111111111');
  expect(screen.getByRole('button', { name: 'Print again' })).toBeInTheDocument();
});

it('is not offered without the print permission', async () => {
  await renderModulePage(<main>Payment<PrintChequeAction documentId={DOC} /></main>, { permissions: ['banking.view'], api: {} });
  expect(screen.queryByRole('button', { name: 'Print cheque' })).toBeNull();
});
