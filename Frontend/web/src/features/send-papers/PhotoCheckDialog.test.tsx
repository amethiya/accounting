import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PhotoCheckDialog } from './PhotoCheckDialog.js';
import { AI_AGREED, aiFailedBody, aiId, aiRunBody, startAiServer } from '../../shared/testing/aiFixtures.js';
import { renderPage } from '../../shared/testing/renderPage.js';

const photo = { id: aiId(20), fileName: 'bill.jpg', contentType: 'image/jpeg' } as never;

describe('PhotoCheckDialog', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('offers to send a blurred photo again', async () => {
    const server = startAiServer({ 'GET /ai/status': AI_AGREED, 'POST /ai/photo-check': aiRunBody('photo_check', { ok: false, problem: 'blurred' }) });
    await renderPage(<PhotoCheckDialog photos={[photo]} onSendAgain={() => undefined} onClose={() => undefined} />, '/', '/');
    expect(await screen.findByText('This is blurred. Please take it again.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send again' })).toBeInTheDocument();
    expect(server.sent('POST /ai/photo-check')).toEqual([{ uploadId: aiId(20) }]);
  });

  it('does not worry the person when the check itself fails', async () => {
    startAiServer({ 'GET /ai/status': AI_AGREED, 'POST /ai/photo-check': aiFailedBody('photo_check', 'busy') });
    await renderPage(<PhotoCheckDialog photos={[photo]} onSendAgain={() => undefined} onClose={() => undefined} />, '/', '/');
    expect(await screen.findByText('Sent. It was not checked.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send again' })).not.toBeInTheDocument();
  });
});
