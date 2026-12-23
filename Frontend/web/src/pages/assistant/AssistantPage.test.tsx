import type { AssistantAnswer } from '@books/shared';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { AssistantPage } from './AssistantPage.js';
import { askAssistant } from '../../shared/api/assistant.js';
import { ApiError } from '../../shared/api/client.js';
import { initTestI18n } from '../../shared/testing/initTestI18n.js';
import { TestProviders } from '../../shared/testing/renderTestUtils.js';

vi.mock('../../shared/api/assistant.js', () => ({ askAssistant: vi.fn() }));

const found: AssistantAnswer = {
  answer: { featureId: 'x', title: 'Credit notes', route: '/sales/credit-notes', reply: 'Credit notes you gave.', steps: ['Open Sales.', 'Choose New.'], tips: [] },
  others: [{ featureId: 'y', title: 'Sales returns', route: '/reports/returns' }, { featureId: 'z', title: 'No link', route: null }],
};
const show = () => render(<TestProviders><MemoryRouter><AssistantPage /></MemoryRouter></TestProviders>);

describe('AssistantPage', () => {
  beforeAll(() => initTestI18n('assistant', 'errors'));
  beforeEach(() => vi.clearAllMocks());

  it('shows the steps and links to the screen', async () => {
    vi.mocked(askAssistant).mockResolvedValue(found);
    show();
    await userEvent.type(screen.getByLabelText('Your question'), '  credit note? {Enter}');
    expect(askAssistant).toHaveBeenCalledWith({ question: 'credit note?', language: 'en' });
    expect(await screen.findByText('Choose New.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Credit notes' })).toHaveAttribute('href', '/sales/credit-notes');
    expect(screen.getByRole('link', { name: 'Sales returns' })).toBeInTheDocument();
    expect(screen.queryByText('No link')).not.toBeInTheDocument();
  });

  it('says so when it does not know', async () => {
    vi.mocked(askAssistant).mockResolvedValue({ answer: null, others: [] });
    show();
    await userEvent.click(screen.getByRole('button', { name: 'Who owes me money?' }));
    expect(await screen.findByText(/could not find/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See all features' })).toHaveAttribute('href', '/features');
  });

  it('keeps the question when asking fails', async () => {
    vi.mocked(askAssistant).mockRejectedValue(new ApiError(429, 'RATE_LIMITED', 'x', undefined, {}));
    show();
    await userEvent.type(screen.getByLabelText('Your question'), 'credit note{Enter}');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByLabelText('Your question')).toHaveValue('credit note');
  });
});
