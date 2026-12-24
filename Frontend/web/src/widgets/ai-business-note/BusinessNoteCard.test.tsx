import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { BusinessNoteCard } from './index.js';
import { AI_AGREED, aiRunBody, startAiServer } from '../../shared/testing/aiFixtures.js';
import { renderPage } from '../../shared/testing/renderPage.js';

describe('BusinessNoteCard', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('writes the note in the chosen language', async () => {
    const note = { from: '2026-11-01', to: '2026-11-30', language: 'hi', lines: ['बिक्री बढ़ी।'] };
    const server = startAiServer({ 'GET /ai/status': AI_AGREED, 'GET /ai/latest?feature=business_note': { run: null }, 'POST /ai/business-note': aiRunBody('business_note', note) });
    await renderPage(<BusinessNoteCard />, '/', '/');
    const user = userEvent.setup();
    await user.click(await screen.findByText('हिन्दी'));
    await user.click(screen.getByRole('button', { name: 'Tell me about last month' }));
    expect(await screen.findByText('बिक्री बढ़ी।')).toBeInTheDocument();
    expect(server.sent('POST /ai/business-note')).toEqual([{ language: 'hi' }]);
  });
});
