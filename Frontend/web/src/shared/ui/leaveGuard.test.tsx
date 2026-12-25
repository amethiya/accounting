import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, Link, RouterProvider } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import { withLeaveGuard } from './leaveGuard.js';

function Form({ onDone, onCancel }: { onDone: () => void; onCancel: () => void; mode?: string }) {
  return (
    <>
      <input aria-label="Note" />
      <button onClick={onDone}>Save</button>
      <button onClick={onCancel}>Cancel</button>
      <Link to="/other">Other page</Link>
    </>
  );
}
const Guarded = withLeaveGuard(Form);

function show(mode?: string) {
  const onDone = vi.fn();
  const onCancel = vi.fn();
  const router = createMemoryRouter([
    { path: '/', element: <Guarded onDone={onDone} onCancel={onCancel} {...(mode ? { mode } : {})} /> },
    { path: '/other', element: <p>Elsewhere</p> },
  ]);
  render(<RouterProvider router={router} />);
  return { onDone, onCancel, router };
}

describe('withLeaveGuard', () => {
  it('lets an untouched form go without a question', async () => {
    const { onCancel } = show();
    await userEvent.click(screen.getByText('Cancel'));
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('asks before Cancel or a link throws away what was typed', async () => {
    const { onCancel, router } = show();
    fireEvent.input(screen.getByLabelText('Note'), { target: { value: 'half' } });
    await userEvent.click(screen.getByText('Cancel'));
    expect(onCancel).not.toHaveBeenCalled();
    expect(await screen.findByRole('alertdialog')).toBeTruthy();
    await userEvent.click(screen.getByText('leave.stay'));
    await userEvent.click(screen.getByText('Other page'));
    expect(router.state.location.pathname).toBe('/');
    await userEvent.click(await screen.findByRole('button', { name: 'leave.confirm' }));
    expect(await screen.findByText('Elsewhere')).toBeTruthy();
  });

  it('does not ask after saving, nor for a template inside a larger form', async () => {
    const { onDone } = show();
    fireEvent.input(screen.getByLabelText('Note'), { target: { value: 'x' } });
    await userEvent.click(screen.getByText('Save'));
    expect(onDone).toHaveBeenCalledOnce();
    await userEvent.click(screen.getByText('Other page'));
    expect(await screen.findByText('Elsewhere')).toBeTruthy();
  });

  it('leaves a template to the form around it', async () => {
    const { onCancel } = show('template');
    fireEvent.input(screen.getByLabelText('Note'), { target: { value: 'x' } });
    await userEvent.click(screen.getByText('Cancel'));
    expect(onCancel).toHaveBeenCalledOnce();
  });
});
