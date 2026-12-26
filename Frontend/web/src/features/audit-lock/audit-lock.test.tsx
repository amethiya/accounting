import type { AuditLockView } from '@books/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';

import { AuditLockControl } from './index.js';
import { renderModulePage } from '../../shared/testing/moduleTestUtils.js';

const ID = '00000000-0000-4000-8000-000000000001';
const none: AuditLockView = { password: null, canReset: false, locks: [] };
const locked: AuditLockView = {
  password: { setBy: { id: ID, name: 'Asha' }, setAt: '2026-06-01T10:00:00.000Z' },
  canReset: false,
  locks: [{ id: ID, kind: 'date', throughDate: '2026-03-31', ledger: null, voucher: null, note: null, lockedBy: { id: ID, name: 'Asha' }, lockedAt: '2026-06-01T10:00:00.000Z' }],
};
const show = (view: AuditLockView, permissions: string[], api: object = {}) => renderModulePage(<AuditLockControl />, { permissions, api: { 'GET /accounting/audit-lock': view, ...api } });

it('asks someone who approves entries for a password first', async () => {
  const page = await show(none, ['accounting.view', 'accounting.approve'], { 'PUT /accounting/audit-lock/password': locked });
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Set audit password' }));
  const dialog = within(await screen.findByRole('dialog'));
  await user.type(dialog.getByLabelText(/New audit password/), 'secret-1');
  await user.type(dialog.getByLabelText(/Type it again/), 'secret-2');
  await user.click(dialog.getByRole('button', { name: 'Save password' }));
  expect(await dialog.findByText('The two passwords are not the same.')).toBeInTheDocument();
  expect(page.sent()).toHaveLength(0);
  await user.clear(dialog.getByLabelText(/Type it again/));
  await user.type(dialog.getByLabelText(/Type it again/), 'secret-1');
  await user.click(dialog.getByRole('button', { name: 'Save password' }));
  await waitFor(() => expect(page.sent()[0]?.body).toEqual({ next: 'secret-1' }));
});

it('offers no password to someone who only looks', async () => {
  await show(none, ['accounting.view']);
  expect(await screen.findByText(/has to set an audit password first/)).toBeInTheDocument();
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});

it('locks through a date and opens again, each time with the password', async () => {
  const page = await show(locked, ['accounting.view'], { 'POST /accounting/audit-lock/locks': locked, [`POST /accounting/audit-lock/locks/${ID}/release`]: { ...locked, locks: [] } });
  const user = userEvent.setup();
  expect(await screen.findByText('All entries through 31-03-2026')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Lock as audited' }));
  let dialog = within(await screen.findByRole('dialog'));
  await user.type(dialog.getByLabelText(/Lock through/), '2026-04-30');
  expect(dialog.getByRole('button', { name: 'Lock' })).toBeDisabled();
  await user.type(dialog.getByLabelText(/Audit password/), 'secret-1');
  await user.click(dialog.getByRole('button', { name: 'Lock' }));
  await waitFor(() => expect(page.sent()[0]?.body).toEqual({ kind: 'date', throughDate: '2026-04-30', note: null, password: 'secret-1' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

  await user.click(screen.getByRole('button', { name: 'Open All entries through 31-03-2026' }));
  dialog = within(await screen.findByRole('dialog'));
  await user.type(dialog.getByLabelText(/Audit password/), 'secret-1');
  await user.click(dialog.getByRole('button', { name: 'Open' }));
  await waitFor(() => expect(page.sent()[1]?.body).toEqual({ password: 'secret-1' }));
});
