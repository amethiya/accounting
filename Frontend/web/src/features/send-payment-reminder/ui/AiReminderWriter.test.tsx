import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AiReminderWriter } from './AiReminderWriter.js';
import { AI_AGREED, aiRunBody, startAiServer } from '../../../shared/testing/aiFixtures.js';
import { renderPage } from '../../../shared/testing/renderPage.js';

describe('AiReminderWriter', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('fills in the names and the amount here, and never sends them out', async () => {
    const server = startAiServer({ 'GET /ai/status': AI_AGREED, 'POST /ai/reminder-text': aiRunBody('reminder_text', { subject: 'Dear {customer}', body: '{amount} is due to {company}.' }) });
    const onWritten = vi.fn();
    await renderPage(<AiReminderWriter customer="Ramesh" amount="1200.00" onWritten={onWritten} />, '/', '/');
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Write it for me' }));
    await waitFor(() => expect(onWritten).toHaveBeenCalledOnce());
    expect(onWritten).toHaveBeenCalledWith({ subject: 'Dear Ramesh', body: expect.stringMatching(/1,200\.00 is due to Acme\.$/) as string });
    expect(server.sent('POST /ai/reminder-text')).toEqual([{ tone: 'friendly', language: 'en' }]);
  });
});
