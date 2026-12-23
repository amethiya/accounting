import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { Combobox } from './Combobox.js';
import { renderWithText } from '../testing/renderWithText.js';

const OPTIONS = [
  { value: 'mh', label: 'Maharashtra' },
  { value: 'mp', label: 'Madhya Pradesh' },
  { value: 'dl', label: 'Delhi' },
];

function ControlledCombobox(props: Partial<ComponentProps<typeof Combobox>>) {
  const [value, setValue] = useState<string | null>(props.value ?? null);
  return (
    <Combobox
      aria-label="State"
      options={OPTIONS}
      value={value}
      onValueChange={(v) => {
        setValue(v);
        props.onValueChange?.(v);
      }}
      {...props}
    />
  );
}

describe('Combobox', () => {
  it('exposes the WAI-ARIA 1.2 combobox roles', () => {
    renderWithText(<ControlledCombobox />);
    const input = screen.getByRole('combobox', { name: 'State' });
    expect(input).toHaveAttribute('aria-autocomplete', 'list');
    expect(input).toHaveAttribute('aria-expanded', 'false');
  });

  it('filters options client-side as the user types', async () => {
    const user = userEvent.setup();
    renderWithText(<ControlledCombobox />);
    await user.type(screen.getByRole('combobox', { name: 'State' }), 'Delhi');
    expect(await screen.findByRole('option', { name: 'Delhi' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Maharashtra' })).not.toBeInTheDocument();
  });

  it('selects an option with ArrowDown then Enter', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderWithText(<ControlledCombobox onValueChange={onValueChange} />);
    const input = screen.getByRole('combobox', { name: 'State' });
    await user.click(input);
    await user.keyboard('{ArrowDown}{Enter}');
    expect(onValueChange).toHaveBeenCalledWith('mh');
  });

  it('closes on Escape and reverts the text to the current selection', async () => {
    const user = userEvent.setup();
    renderWithText(<ControlledCombobox value="mh" />);
    const input = screen.getByRole('combobox', { name: 'State' }) as HTMLInputElement;
    expect(input.value).toBe('Maharashtra');
    await user.click(input);
    await user.type(input, 'x');
    expect(input.value).toBe('Maharashtrax');
    await user.keyboard('{Escape}');
    expect(input.value).toBe('Maharashtra');
  });

  it('shows a loading row', async () => {
    renderWithText(<ControlledCombobox loading />);
    await userEvent.setup().click(screen.getByRole('combobox', { name: 'State' }));
    expect(await screen.findByText('Loading…')).toBeInTheDocument();
  });

  it('shows emptyText when nothing matches', async () => {
    const user = userEvent.setup();
    renderWithText(<ControlledCombobox emptyText="No states found" />);
    await user.type(screen.getByRole('combobox', { name: 'State' }), 'zzz');
    expect(await screen.findByText('No states found')).toBeInTheDocument();
  });

  it('shows a clear button when clearable and a value is set, which clears the selection', async () => {
    const onValueChange = vi.fn();
    renderWithText(<ControlledCombobox value="mh" clearable onValueChange={onValueChange} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Clear selection' }));
    expect(onValueChange).toHaveBeenCalledWith(null);
  });

  it('stays open after a click, with every option on show, and picks the one clicked', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderWithText(<ControlledCombobox onValueChange={onValueChange} />);
    const input = screen.getByRole('combobox', { name: 'State' });
    await user.click(input);
    expect(await screen.findAllByRole('option')).toHaveLength(OPTIONS.length);
    await user.click(input);
    expect(screen.getAllByRole('option')).toHaveLength(OPTIONS.length);
    await user.click(screen.getByRole('option', { name: 'Delhi' }));
    expect(onValueChange).toHaveBeenCalledWith('dl');
  });
});
