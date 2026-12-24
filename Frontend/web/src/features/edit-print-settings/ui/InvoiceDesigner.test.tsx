import { THEME_COLORS } from '@books/theme/palette';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { EditPrintSettingsForm } from './EditPrintSettingsForm.js';
import type { SentRequest } from '../../../shared/testing/moduleTestUtils.js';
import { onePage, renderModulePage } from '../../../shared/testing/moduleTestUtils.js';
import { testSettings } from '../../../shared/testing/salesFixtures.js';

type Sent = { design: { layout: string; color: string | null; textSize: string; parts: Record<string, boolean> } };
const PREVIEW = 'POST /sales/print-preview';
const api = {
  'GET /masters/bank-accounts': onePage([]),
  'PUT /settings/print': testSettings,
  [PREVIEW]: (r: SentRequest) => ({ html: `<p>${(r.body as Sent).design.layout}</p>`, paperSize: 'a4' }),
};
const show = (canEdit = true) => renderModulePage(<EditPrintSettingsForm settings={testSettings} canEdit={canEdit} />, { permissions: ['settings.view', 'settings.edit'], api });
afterEach(() => vi.unstubAllGlobals());

describe('invoice designer', () => {
  it('draws the choices before anything is saved, in a frame that cannot run scripts', async () => {
    const page = await show();
    const user = userEvent.setup();
    const frame = await screen.findByTitle('Preview');
    expect(frame).toHaveAttribute('sandbox', '');
    expect(frame).toHaveAttribute('srcdoc', '<p>classic</p>');
    await user.click(screen.getByRole('button', { name: 'Banner' }));
    await waitFor(() => expect(screen.getByTitle('Preview')).toHaveAttribute('srcdoc', '<p>banner</p>'));
    expect(page.sent().every((r) => r.path === '/sales/print-preview')).toBe(true);
  });
  it('saves the layout, colour, text size and parts', async () => {
    const page = await show();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Boxed' }));
    await user.click(screen.getByRole('button', { name: 'Navy' }));
    await user.click(screen.getByRole('radio', { name: 'Large' }));
    await user.click(screen.getByRole('checkbox', { name: 'Tax summary table' }));
    expect(screen.getByRole('button', { name: 'Navy' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(page.sent().some((r) => r.method === 'PUT')).toBe(true));
    const body = page.sent().find((r) => r.method === 'PUT')?.body as Sent;
    expect(body).toMatchObject({ expectedVersion: testSettings.version, design: { layout: 'boxed', color: THEME_COLORS.find((c) => c.id === 'navy')?.value, textSize: 'large', parts: { taxSummary: false, terms: true } } });
  });
  it('goes back to the app colour', async () => {
    await show();
    const user = userEvent.setup();
    const app = await screen.findByRole('button', { name: 'App colour' });
    await user.click(screen.getByRole('button', { name: 'Plum' }));
    expect(app).toHaveAttribute('aria-pressed', 'false');
    await user.click(app);
    expect(app).toHaveAttribute('aria-pressed', 'true');
  });
  it('shows the design but lets nobody change it without the permission', async () => {
    await show(false);
    expect(await screen.findByRole('button', { name: 'Banner' })).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: 'Notes' })).toBeDisabled();
  });
});
