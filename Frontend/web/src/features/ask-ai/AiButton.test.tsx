import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AgreementCard, AiButton } from './index.js';
import { AI_AGREED, startAiServer } from '../../shared/testing/aiFixtures.js';
import { renderPage } from '../../shared/testing/renderPage.js';

const notYet = { ...AI_AGREED, company: { ...AI_AGREED.company!, agreed: false, by: null, name: null, at: null } };

describe('asking the AI', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is not there while AI is off or not in the plan', async () => {
    const server = startAiServer({ 'GET /ai/status': { ...AI_AGREED, inPlan: false } });
    await renderPage(<AiButton onAsk={() => undefined}>Go</AiButton>, '/', '/');
    await waitFor(() => expect(server.calls).toHaveLength(1));
    expect(screen.queryByRole('button', { name: 'Go' })).not.toBeInTheDocument();
  });

  it('asks for the agreement first, needs the tick, then goes on', async () => {
    const server = startAiServer({ 'GET /ai/status': notYet, 'PUT /ai/agreement': AI_AGREED });
    const onAsk = vi.fn();
    await renderPage(<AiButton onAsk={onAsk}>Go</AiButton>, '/', '/');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Go' }));
    expect(onAsk).not.toHaveBeenCalled();
    await user.click(await screen.findByRole('button', { name: 'Agree' }));
    expect(await screen.findByText('Tick this first.')).toBeInTheDocument();
    expect(server.sent('PUT /ai/agreement')).toEqual([]);
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: 'Agree' }));
    await waitFor(() => expect(onAsk).toHaveBeenCalledOnce());
    expect(server.sent('PUT /ai/agreement')).toEqual([{ agreed: true, written: false }]);
  });

  it('makes an accountant confirm the written permission', async () => {
    const server = startAiServer({ 'GET /ai/status': { ...notYet, company: { ...notYet.company, needsWritten: true } }, 'PUT /ai/agreement': AI_AGREED });
    await renderPage(<AgreementCard />, '/', '/');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Agree to AI help' }));
    await user.click(await screen.findByRole('checkbox', { name: /written permission from Acme/ }));
    await user.click(screen.getByRole('button', { name: 'Agree' }));
    await waitFor(() => expect(server.sent('PUT /ai/agreement')).toEqual([{ agreed: true, written: true }]));
  });

  it('sends someone without the right to the owner', async () => {
    startAiServer({ 'GET /ai/status': { ...notYet, company: { ...notYet.company, canChange: false } } });
    await renderPage(<AiButton onAsk={() => undefined}>Go</AiButton>, '/', '/');
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Go' }));
    expect(await screen.findByText(/Ask the owner of the business/)).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('stops it again', async () => {
    const server = startAiServer({ 'GET /ai/status': AI_AGREED, 'PUT /ai/agreement': notYet });
    await renderPage(<AgreementCard />, '/', '/');
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Stop AI help' }));
    expect(await screen.findByRole('button', { name: 'Agree to AI help' })).toBeInTheDocument();
    expect(server.sent('PUT /ai/agreement')).toEqual([{ agreed: false }]);
  });
});
