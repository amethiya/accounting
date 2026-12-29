import { act, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ToastProvider } from './Toast.js';
import { toast } from '../lib/toastStore.js';
import { renderWithText } from '../testing/renderWithText.js';

describe('ToastProvider / toast', () => {
  it('renders a queued toast with its tone and auto-dismisses after its duration', () => {
    // A held clock: with a real one, a busy machine can let the toast close before the first check.
    vi.useFakeTimers();
    try {
      renderWithText(<ToastProvider duration={3000} />);
      act(() => {
        toast({ tone: 'success', title: 'Customer saved', description: 'Acme Traders was created.' });
      });
      act(() => vi.advanceTimersByTime(2900));
      expect(screen.getByText('Customer saved')).toBeInTheDocument();
      expect(screen.getByText('Acme Traders was created.')).toBeInTheDocument();

      act(() => vi.advanceTimersByTime(1000));
      expect(screen.queryByText('Customer saved')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('sits in the top right corner and lets clicks through when empty', () => {
    renderWithText(<ToastProvider />);
    expect(screen.getByRole('list')).toHaveClass('right-0', 'top-14', 'pointer-events-none');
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
