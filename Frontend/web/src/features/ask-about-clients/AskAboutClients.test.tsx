import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AskAboutClients } from './index.js';
import { aiId, aiRunBody, startAiServer } from '../../shared/testing/aiFixtures.js';
import { renderPage } from '../../shared/testing/renderPage.js';

const filter = { understood: true, papers: { period: '2026-11', kind: 'purchase_bill', sent: false }, match: 'all', conditions: [{ field: 'gst_late', is: 'at_least', value: '1' }], name: '', sortBy: 'name', most: false, limit: null };
const STATUS = { on: true, inPlan: true, company: null };

describe('AskAboutClients', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('answers with a list to open and says how the question was understood', async () => {
    const rows = [{ company: { id: aiId(7), name: 'Asha Stores', gstin: null }, health: 'ok', values: [{ field: 'papers', value: '0' }, { field: 'gst_late', value: '2' }] }];
    startAiServer({ 'GET /ai/status': STATUS, 'POST /ai/client-question': aiRunBody('client_question', filter), [`GET /ai/client-answers/${aiId(90)}`]: { filter, total: 3, rows } });
    const onOpen = vi.fn();
    await renderPage(<AskAboutClients onOpen={onOpen} />, '/', '/');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Your question'), 'Who has not sent November bills?{Enter}');
    await user.click(await screen.findByRole('button', { name: 'Asha Stores', gstin: null }));
    expect(onOpen).toHaveBeenCalledWith(aiId(7));
    expect(screen.getByText('3 clients.')).toBeInTheDocument();
    expect(screen.getByText(/did not send purchase bills for .*2026, and Late GST returns at least 1/)).toBeInTheDocument();
    expect(screen.getByText('Papers sent: 0 · Late GST returns: 2')).toBeInTheDocument();
  });

  it('says so when the question is about something else', async () => {
    const other = { ...filter, understood: false, papers: null, conditions: [] };
    startAiServer({ 'GET /ai/status': STATUS, 'POST /ai/client-question': aiRunBody('client_question', other), [`GET /ai/client-answers/${aiId(90)}`]: { filter: other, total: 0, rows: [] } });
    await renderPage(<AskAboutClients onOpen={() => undefined} />, '/', '/');
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Who has GST returns that are late?' }));
    expect(await screen.findByText('This cannot be answered yet')).toBeInTheDocument();
  });
});
