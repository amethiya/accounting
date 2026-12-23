import { act, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ToastProvider } from './Toast.js';
import { toast } from '../lib/toastStore.js';
import { renderWithText } from '../testing/renderWithText.js';

describe('ToastProvider / toast', () => {
  it('renders a queued toast with its tone and auto-dismisses after its duration', async () => {
    renderWithText(<ToastProvider duration={50} />);

    act(() => {
      toast({ tone: 'success', title: 'Customer saved', description: 'Acme Traders was created.' });
    });

    expect(await screen.findByText('Customer saved')).toBeInTheDocument();
    expect(screen.getByText('Acme Traders was created.')).toBeInTheDocument();

    await waitFor(() => expect(screen.queryByText('Customer saved')).not.toBeInTheDocument(), { timeout: 2000 });
  });

  it('can be dismissed via the close button', async () => {
    renderWithText(<ToastProvider duration={60000} />);
    act(() => {
      toast({ tone: 'danger', title: 'Save failed' });
    });
    const closeButton = await screen.findByRole('button', { name: 'Dismiss' });
    closeButton.click();
    await waitFor(() => expect(screen.queryByText('Save failed')).not.toBeInTheDocument());
  });
});
