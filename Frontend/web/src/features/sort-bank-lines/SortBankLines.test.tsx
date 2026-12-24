import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SortBankLines } from './index.js';
import { AI_AGREED, aiId, aiRunBody, startAiServer } from '../../shared/testing/aiFixtures.js';
import { renderPage } from '../../shared/testing/renderPage.js';

const line = (n: number, name: string | null, sure: boolean) => ({ txnId: aiId(n), date: '2026-12-01', narration: `UPI ${n}`, debit: null, credit: '100.00', to: name ? { kind: 'party', id: aiId(n + 100), name } : null, sure });

describe('SortBankLines', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('ticks only the sure ones and places what is ticked', async () => {
    const result = { lines: [line(2, 'Ramesh', true), line(3, 'Suresh', false), line(4, null, false)], left: 5 };
    const server = startAiServer({ 'GET /ai/status': AI_AGREED, 'POST /ai/bank-lines': aiRunBody('bank_lines', result), 'POST /apply-bank-lines': { placed: 1 } });
    await renderPage(<SortBankLines />, '/', '/');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Sort with AI' }));
    expect(await screen.findByRole('checkbox', { name: /Ramesh/ })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /Suresh.*not sure/ })).not.toBeChecked();
    expect(screen.getByText('AI had no idea about 1 line.')).toBeInTheDocument();
    expect(server.sent('POST /apply-bank-lines')).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Place 1 line' }));
    await waitFor(() => expect(server.sent('POST /apply-bank-lines')).toEqual([{ txnIds: [aiId(2)] }]));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
