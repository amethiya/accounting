import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { Select } from './Select.js';

const OPTIONS = [
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
];

describe('Select', () => {
  it('shows the placeholder when nothing is selected', () => {
    render(<Select aria-label="Status" placeholder="Choose a status" options={OPTIONS} />);
    expect(screen.getByText('Choose a status')).toBeInTheDocument();
  });

  it('opens with the keyboard and selects the highlighted option with Enter', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(<Select aria-label="Status" options={OPTIONS} onValueChange={onValueChange} />);

    const trigger = screen.getByRole('combobox', { name: 'Status' });
    trigger.focus();
    await user.keyboard('{Enter}');

    const listbox = await screen.findByRole('listbox');
    expect(listbox).toBeInTheDocument();

    // Radix highlights the first option on open; Enter commits it.
    await user.keyboard('{Enter}');
    expect(onValueChange).toHaveBeenCalledWith('active');
  });

  it('moves the highlight with ArrowDown before committing', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(<Select aria-label="Status" options={OPTIONS} onValueChange={onValueChange} />);

    screen.getByRole('combobox', { name: 'Status' }).focus();
    await user.keyboard('{Enter}');
    await screen.findByRole('listbox');

    await user.keyboard('{ArrowDown}{Enter}');
    expect(onValueChange).toHaveBeenCalledWith('inactive');
  });

  it('closes on Escape without selecting', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(<Select aria-label="Status" options={OPTIONS} onValueChange={onValueChange} />);

    screen.getByRole('combobox', { name: 'Status' }).focus();
    await user.keyboard('{Enter}');
    await screen.findByRole('listbox');
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(onValueChange).not.toHaveBeenCalled();
  });
});
