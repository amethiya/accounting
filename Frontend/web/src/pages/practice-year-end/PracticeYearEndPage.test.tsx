import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PracticeYearEndPage } from './PracticeYearEndPage.js';
import { renderPage } from '../../shared/testing/renderPage.js';
import { board, signIn, stubApi } from '../../shared/testing/yearEndFixtures.js';

const BOARD = 'GET /practice/year-end/status';
const FIRM = '66666666-6666-4666-8666-666666666666';
const open = (query = '') => renderPage(<PracticeYearEndPage />, '/practice/year-end', `/practice/year-end${query}`);

describe('PracticeYearEndPage', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('lists the clients, and a tile filters the list through the URL', async () => {
    signIn(['company.view'], { kind: 'scope', scopeType: 'ca_firm', scopeId: FIRM });
    const calls = stubApi({ [BOARD]: () => board });
    const user = userEvent.setup();
    await open('?fy=2025');

    expect((await screen.findAllByText('Demo Traders')).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/AAAFD1234A/).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Open, year ended').length).toBeGreaterThan(0);
    expect(calls[0]?.url).toContain('fy=2025');

    await user.click(screen.getByRole('button', { name: /^Closed/ }));
    await waitFor(() => expect(calls.at(-1)?.url).toContain('status=closed'));
    expect(screen.getByTestId('where')).toHaveTextContent('status=closed');
  });

  it('keeps a filter from the link', async () => {
    signIn(['company.view'], { kind: 'scope', scopeType: 'ca_firm', scopeId: FIRM });
    const calls = stubApi({ [BOARD]: () => board });
    await open('?status=not_exported');
    await waitFor(() => expect(calls[0]?.url).toContain('status=not_exported'));
  });

  it('asks a user outside a firm to choose one, and sends nothing', async () => {
    signIn(['company.view']);
    const calls = stubApi({ [BOARD]: () => board });
    await open();
    expect(await screen.findByText('Choose a CA firm')).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });
});
