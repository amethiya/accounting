import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { BooksCheckPage } from './BooksCheckPage.js';
import { AI_AGREED, aiId, aiRunBody, startAiServer } from '../../shared/testing/aiFixtures.js';
import { renderPage } from '../../shared/testing/renderPage.js';

const entry = { kind: 'purchase', id: aiId(30), number: 'PB-7', date: '2026-11-03', party: 'Shree Steel', total: '500.00' };
const result = { from: '2026-11-01', to: '2026-11-30', looked: 12, cut: false, findings: [{ kind: 'same_bill_twice', text: 'PB-7 and PB-9 look like one bill.', entries: [entry] }] };

describe('BooksCheckPage', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('lists what to look at, with a link to each entry', async () => {
    const server = startAiServer({ 'GET /ai/status': AI_AGREED, 'GET /ai/latest?feature=books_check': { run: null }, 'POST /ai/books-check': aiRunBody('books_check', result) });
    await renderPage(<BooksCheckPage />, '/', '/');
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Check this month' }));
    expect(await screen.findByText('PB-7 and PB-9 look like one bill.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'PB-7' })).toHaveAttribute('href', `/purchase/bills/${aiId(30)}`);
    expect(screen.getByText('12 entries were looked at.')).toBeInTheDocument();
    expect(server.sent('POST /ai/books-check')).toHaveLength(1);
  });

  it('shows the last check again without asking', async () => {
    const server = startAiServer({ 'GET /ai/status': AI_AGREED, 'GET /ai/latest?feature=books_check': { run: aiRunBody('books_check', { ...result, findings: [] }) } });
    await renderPage(<BooksCheckPage />, '/', '/');
    expect(await screen.findByText('Nothing stood out')).toBeInTheDocument();
    expect(server.calls.filter((c) => c.to.startsWith('POST'))).toEqual([]);
  });

  it('says so while AI is off', async () => {
    startAiServer({ 'GET /ai/status': { on: false, inPlan: true, company: null } });
    await renderPage(<BooksCheckPage />, '/', '/');
    expect(await screen.findByText('AI help is off')).toBeInTheDocument();
  });
});
