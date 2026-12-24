import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { DateRangePicker } from './DateRangePicker.js';
import { Input } from './Input.js';
import { renderWithText } from '../testing/renderWithText.js';

function Field({ onValue, ...rest }: { onValue: (v: string) => void; min?: string }) {
  const [value, setValue] = useState('2026-12-10');
  return (
    <Input
      type="date"
      aria-label="Invoice date"
      value={value}
      onChange={(e) => {
        setValue(e.target.value);
        onValue(e.target.value);
      }}
      {...rest}
    />
  );
}

describe('Input type="date"', () => {
  it('shows the day first in a browser that writes the month first', async () => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('en-US');
    renderWithText(<Field onValue={vi.fn()} />);
    expect(screen.getByText('10-12-2026')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Open calendar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Clear dates' }));
    expect(screen.getByText('DD-MM-YYYY')).toBeInTheDocument();
    vi.restoreAllMocks();
  });

  it('leaves the field alone in a browser that already writes the day first', () => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('en-IN');
    renderWithText(<Field onValue={vi.fn()} />);
    expect(screen.queryByText('10-12-2026')).not.toBeInTheDocument();
    vi.restoreAllMocks();
  });

  it('writes the day picked in the calendar through onChange', async () => {
    const onValue = vi.fn();
    renderWithText(<Field onValue={onValue} />);
    await userEvent.click(screen.getByRole('button', { name: 'Open calendar' }));
    await userEvent.click(screen.getByRole('button', { name: /22 December 2026/ }));
    expect(onValue).toHaveBeenLastCalledWith('2026-12-22');
    expect(onValue).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Invoice date')).toHaveValue('2026-12-22');
  });

  it('moves by keyboard across months', async () => {
    const onValue = vi.fn();
    renderWithText(<Field onValue={onValue} />);
    await userEvent.click(screen.getByRole('button', { name: 'Open calendar' }));
    await userEvent.keyboard('{PageDown}{ArrowRight}{Enter}');
    expect(onValue).toHaveBeenLastCalledWith('2027-01-11');
  });

  it('does not offer days before the earliest one', async () => {
    renderWithText(<Field onValue={vi.fn()} min="2026-12-05" />);
    await userEvent.click(screen.getByRole('button', { name: 'Open calendar' }));
    expect(screen.getByRole('button', { name: / 4 December 2026/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: / 5 December 2026/ })).toBeEnabled();
  });

  it('clears the date', async () => {
    const onValue = vi.fn();
    renderWithText(<Field onValue={onValue} />);
    await userEvent.click(screen.getByRole('button', { name: 'Open calendar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Clear dates' }));
    expect(onValue).toHaveBeenLastCalledWith('');
  });
});

describe('DateRangePicker', () => {
  it('shows the month before beside this one, and clears', async () => {
    const onChange = vi.fn();
    renderWithText(<DateRangePicker label="Invoice date" from="2026-12-01" to={null} onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: /Invoice date/ }));
    expect(screen.getByText('December 2026')).toBeInTheDocument();
    expect(screen.getByText('January 2027')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Clear dates' }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith({ from: null, to: null });
  });

  it('takes two clicks in either order', async () => {
    const onChange = vi.fn();
    renderWithText(<DateRangePicker label="Invoice date" from="2026-12-01" to="2026-12-31" onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: /Invoice date/ }));
    await userEvent.click(screen.getByRole('button', { name: /20 December 2026/ }));
    expect(onChange).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: /11 December 2026/ }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith({ from: '2026-12-11', to: '2026-12-20' });
  });
});
