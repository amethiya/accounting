import { positiveMoney, recordName } from '@books/shared';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { RecordForm } from './RecordForm.js';
import { ApiError } from '../api/client.js';
import { renderModulePage } from '../testing/moduleTestUtils.js';

const schema = z.object({ name: recordName(), amount: positiveMoney, note: z.string().nullable(), years: z.number().int() });

async function renderForm(onSubmit = vi.fn(async () => undefined), onCancel = vi.fn()) {
  await renderModulePage(
    <RecordForm
      schema={schema}
      initial={{ name: '', amount: '', note: '', years: '3' }}
      onSubmit={onSubmit}
      onCancel={onCancel}
      derive={(patch) => (patch.name === 'Van' ? { ...patch, amount: '500' } : patch)}
      fields={[
        { name: 'name', label: 'Name', kind: 'text', required: true },
        { name: 'amount', label: 'Amount', kind: 'money', required: true },
        { name: 'note', label: 'Note', kind: 'textarea', show: (v) => v.name !== 'Hidden' },
        { name: 'years', label: 'Years', kind: 'integer' },
      ]}
    />,
    { permissions: [], api: {} },
  );
  return { onSubmit, onCancel, user: userEvent.setup() };
}
afterEach(() => vi.unstubAllGlobals());

describe('RecordForm', () => {
  it('sends blanks as null and whole numbers as numbers', async () => {
    const { onSubmit, user } = await renderForm();
    await user.type(screen.getByLabelText(/^Name/), 'Van');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect((onSubmit.mock.calls as unknown[][])[0]![0]).toMatchObject({ name: 'Van', amount: '500', note: null, years: 3 });
  });

  it('keeps an invalid form open, marks the field and sends nothing', async () => {
    const { onSubmit, user } = await renderForm();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByLabelText(/^Name/)).toHaveAttribute('aria-invalid', 'true');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('shows the reason the server refused', async () => {
    const refuse = vi.fn(async () => {
      throw new ApiError(409, 'CONFLICT', 'raw text', { reason: 'MODULE_STATE_INVALID' } as never);
    });
    const { user } = await renderForm(refuse as never);
    await user.type(screen.getByLabelText(/^Name/), 'Van');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  it('asks before throwing away typed values', async () => {
    const { onCancel, user } = await renderForm();
    await user.type(screen.getByLabelText(/^Name/), 'V');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).not.toHaveBeenCalled();
    await user.click(await screen.findByRole('button', { name: /discard/i }));
    expect(onCancel).toHaveBeenCalled();
  });

  it('hides a field its condition rules out', async () => {
    const { user } = await renderForm();
    await user.type(screen.getByLabelText(/^Name/), 'Hidden');
    expect(screen.queryByLabelText('Note')).not.toBeInTheDocument();
  });
});
