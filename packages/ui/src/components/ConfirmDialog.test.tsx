import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { ConfirmDialog } from './ConfirmDialog.js';
import { renderWithText } from '../testing/renderWithText.js';

function Example({ onConfirm }: { onConfirm: () => void | Promise<void> }) {
  const [open, setOpen] = useState(true);
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={setOpen}
      title="Deactivate Acme Traders?"
      description="It will no longer appear in pickers for new entries."
      confirmLabel="Deactivate"
      tone="danger"
      onConfirm={onConfirm}
    />
  );
}

describe('ConfirmDialog', () => {
  it('sends initial focus to Cancel', async () => {
    renderWithText(<Example onConfirm={() => {}} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus());
  });

  it('shows a loading state on the confirm button while onConfirm runs, then closes', async () => {
    const user = userEvent.setup();
    let resolveConfirm!: () => void;
    const onConfirm = vi.fn(() => new Promise<void>((resolve) => (resolveConfirm = resolve)));
    renderWithText(<Example onConfirm={onConfirm} />);

    const confirmButton = screen.getByRole('button', { name: 'Deactivate' });
    await user.click(confirmButton);
    expect(confirmButton).toHaveAttribute('aria-busy', 'true');

    resolveConfirm();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
