import type { NoticeDetail, NoticeView } from '@books/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { NoticePage } from './NoticePage.js';
import { NoticesPage } from './NoticesPage.js';
import { onePage, refusal, renderModulePage } from '../../shared/testing/moduleTestUtils.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const view: NoticeView = {
  id: id(1),
  code: 'NT-00001',
  tax: 'gst',
  subject: 'Difference in GSTR-3B and GSTR-2B',
  reference: 'ASMT-10/77',
  receivedOn: '2026-12-10',
  replyBy: '2026-12-25',
  daysLeft: 2,
  demand: '45000.00',
  handler: { id: id(5), name: 'Asha' },
  status: 'open',
  fileCount: 1,
  version: 3,
};
const notice: NoticeDetail = {
  ...view,
  section: '61',
  period: '2025-26',
  notes: null,
  reply: null,
  repliedOn: null,
  replyReference: null,
  closedOn: null,
  outcome: null,
  outcomeNote: null,
  files: [{ id: id(9), kind: 'notice', fileName: 'asmt10.pdf', contentType: 'application/pdf', sizeBytes: 2048, uploadedBy: 'Asha', createdAt: '2026-12-10T08:00:00.000Z' }],
};
const all = ['gst.view', 'gst.create', 'gst.edit'];
const people = { 'GET /notices/people': { people: [{ id: id(5), name: 'Asha' }] } };
const list = { 'GET /notices/summary': { open: 1, late: 0, soon: 1, demand: '45000.00' }, 'GET /notices': onePage([view]), ...people };
const at = { path: `/notices/${id(1)}`, route: '/notices/:id' };
const one = { [`GET /notices/${id(1)}`]: notice, ...people };
afterEach(() => vi.unstubAllGlobals());

describe('the list of notices', () => {
  it('shows who handles each notice and how long is left', async () => {
    const page = await renderModulePage(<NoticesPage />, { permissions: all, api: list });
    const row = within((await screen.findByText(view.subject)).closest('tr')!);
    expect(row.getByText('2 days left')).toBeInTheDocument();
    expect(row.getByText('Asha')).toBeInTheDocument();
    expect(page.requests.find((r) => r.path === '/notices')!.query.get('show')).toBe('open');
  });

  it('adds a notice nobody handles yet', async () => {
    const page = await renderModulePage(<NoticesPage />, { permissions: all, api: { ...list, 'POST /notices': notice } });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Add notice' }));
    const form = within(await screen.findByRole('dialog'));
    await user.type(form.getByLabelText(/^What it is about/), 'Notice for late return');
    await user.type(form.getByLabelText(/^Reply by/), '2099-12-31');
    await user.click(form.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(page.sent()).toHaveLength(1));
    expect(page.sent()[0]!.body).toMatchObject({ tax: 'income_tax', subject: 'Notice for late return', replyBy: '2099-12-31', handlerId: null, demand: null });
  });

  it('asks for the reply date before sending', async () => {
    const page = await renderModulePage(<NoticesPage />, { permissions: all, api: list });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Add notice' }));
    const form = within(await screen.findByRole('dialog'));
    await user.type(form.getByLabelText(/^What it is about/), 'Notice');
    await user.click(form.getByRole('button', { name: 'Save' }));
    expect(await form.findByRole('alert')).toBeInTheDocument();
    expect(page.sent()).toHaveLength(0);
  });
});

describe('one notice', () => {
  it('records the reply with the version it was read at', async () => {
    const page = await renderModulePage(<NoticePage />, { ...at, permissions: all, api: { ...one, [`POST /notices/${id(1)}/reply`]: notice } });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Record reply' }));
    const form = within(await screen.findByRole('dialog'));
    await user.type(form.getByLabelText(/^What was replied/), 'Credit notes explain the gap');
    await user.click(form.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(page.sent()[0]?.body).toMatchObject({ reply: 'Credit notes explain the gap', replyReference: null, version: 3 }));
  });

  it('keeps the form open and says why when a save is refused', async () => {
    await renderModulePage(<NoticePage />, { ...at, permissions: all, api: { ...one, [`POST /notices/${id(1)}/close`]: refusal(409, 'CONFLICT', 'RECORD_VERSION_CONFLICT') } });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Close notice' }));
    const form = within(await screen.findByRole('dialog'));
    await user.click(form.getByRole('button', { name: 'Close notice' }));
    expect(await form.findByRole('alert')).toBeInTheDocument();
  });

  it('sends the papers with their kind', async () => {
    const page = await renderModulePage(<NoticePage />, { ...at, permissions: all, api: { ...one, [`POST /notices/${id(1)}/files`]: notice } });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Add papers' }));
    const form = within(await screen.findByRole('dialog'));
    // With no file chosen the form says so and sends nothing.
    await user.click(form.getByRole('button', { name: 'Add papers' }));
    expect(await form.findByRole('alert')).toBeInTheDocument();
    expect(page.sent()).toHaveLength(0);
    await user.upload(screen.getByTestId('add-files-input'), new File(['x'], 'reply.pdf', { type: 'application/pdf' }));
    await user.click(form.getByRole('button', { name: 'Add papers' }));
    await waitFor(() => expect(page.sent()).toHaveLength(1));
  });

  it('asks before removing a paper', async () => {
    const page = await renderModulePage(<NoticePage />, { ...at, permissions: all, api: { ...one, [`DELETE /notices/${id(1)}/files/${id(9)}`]: { ...notice, files: [] } } });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Remove' }));
    const dialog = within(await screen.findByRole('alertdialog'));
    expect(dialog.getByText(/asmt10\.pdf/)).toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(page.sent()[0]?.method).toBe('DELETE'));
  });

  it('offers a closed notice only to be opened again', async () => {
    const closed: NoticeDetail = { ...notice, status: 'closed', daysLeft: null, closedOn: '2026-12-20', outcome: 'no_demand' };
    await renderModulePage(<NoticePage />, { ...at, permissions: all, api: { ...one, [`GET /notices/${id(1)}`]: closed } });
    expect(await screen.findByText('Settled, nothing to pay')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open again' })).toBeInTheDocument();
    for (const name of ['Edit', 'Close notice', 'Record reply']) expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
  });

  it('gives a viewer nothing to change', async () => {
    await renderModulePage(<NoticePage />, { ...at, permissions: ['gst.view'], api: one });
    await screen.findByRole('heading', { name: view.subject });
    for (const name of ['Edit', 'Close notice', 'Record reply', 'Add papers', 'Remove']) expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
  });
});
