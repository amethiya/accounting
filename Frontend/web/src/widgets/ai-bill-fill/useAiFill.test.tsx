import type { AiBill } from '@books/shared';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useAiFill } from './index.js';
import { AI_AGREED, aiFailedBody, aiRunBody, startAiServer } from '../../shared/testing/aiFixtures.js';
import { renderPage } from '../../shared/testing/renderPage.js';

const bill = (number: string, check: AiBill['check'] = []): AiBill => ({ as: 'sale', party: null, partyName: 'Ramesh Traders', partyGstin: '', number, date: null, total: '', pricesIncludeTax: false, lines: [], check });
const nameOf = (b: AiBill) => Promise.resolve(b.number);

function Page() {
  const fill = useAiFill('sale', nameOf);
  return (
    <>
      {fill.panel}
      <p>form: {fill.suggestion ?? 'empty'}</p>
      <button type="button" onClick={fill.accept}>
        Save
      </button>
    </>
  );
}
const WORDS = 'What did you sell?';

describe('useAiFill', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('fills the form from a sentence, says what to look at, and tells the server when it is saved', async () => {
    const run = aiRunBody('sale_words', bill('one', ['party']));
    const server = startAiServer({ 'GET /ai/status': AI_AGREED, 'POST /ai/sale-words': run, 'POST /decision': {} }, ['sales.create']);
    await renderPage(<Page />, '/', '/');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(WORDS), '20 bags of cement');
    await user.click(screen.getByRole('button', { name: 'Fill in the form' }));
    expect(await screen.findByText('form: one')).toBeInTheDocument();
    expect(screen.getByText(/The bill is to Ramesh Traders \(no GSTIN found\)/)).toBeInTheDocument();
    expect(server.sent('POST /ai/sale-words')).toEqual([{ words: '20 bags of cement' }]);
    expect(server.sent('POST /decision')).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(server.sent('POST /decision')).toEqual([{ decision: 'accepted' }]));
  });

  it('keeps the newest answer when a paper and a sentence were both used', async () => {
    const sentPaper = { id: '00000000-0000-4000-8000-000000000050', kind: 'sales_bill', fileName: 'a.jpg', contentType: 'image/jpeg' };
    startAiServer({ 'GET /ai/status': AI_AGREED, 'POST /ai/bill-read': aiRunBody('bill_read', bill('paper'), 70), 'POST /ai/sale-words': aiRunBody('sale_words', bill('words'), 71) }, ['sales.create', 'portal.view']);
    const { usePaperBesideStore } = await import('../../features/paper-beside/index.js');
    usePaperBesideStore.setState({ paper: sentPaper as never });
    await renderPage(<Page />, '/', '/');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Read the paper on the right' }));
    expect(await screen.findByText('form: paper')).toBeInTheDocument();
    await user.type(screen.getByLabelText(WORDS), 'two chairs to Asha');
    await user.click(screen.getByRole('button', { name: 'Fill in the form' }));
    expect(await screen.findByText('form: words')).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.getByText('form: words')).toBeInTheDocument();
    usePaperBesideStore.setState({ paper: null });
  });

  it('leaves the form alone and says why when there is no answer', async () => {
    startAiServer({ 'GET /ai/status': AI_AGREED, 'POST /ai/sale-words': aiFailedBody('sale_words', 'limit') }, ['sales.create']);
    await renderPage(<Page />, '/', '/');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(WORDS), 'two chairs');
    await user.click(screen.getByRole('button', { name: 'Fill in the form' }));
    expect(await screen.findByText(/This month's limit for AI help is used up/)).toBeInTheDocument();
    expect(screen.getByText('form: empty')).toBeInTheDocument();
  });
});
