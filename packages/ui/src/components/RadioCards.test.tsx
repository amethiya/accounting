import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { RadioCards } from './RadioCards.js';

const OPTIONS = [
  { value: 'dr', label: 'Debit' },
  { value: 'cr', label: 'Credit' },
];

describe('RadioCards', () => {
  it('exposes role=radiogroup with the selected option checked', () => {
    render(<RadioCards aria-label="Dr/Cr" options={OPTIONS} value="dr" onValueChange={() => {}} />);
    expect(screen.getByRole('radiogroup', { name: 'Dr/Cr' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Debit' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Credit' })).not.toBeChecked();
  });

  it('calls onValueChange on selection', () => {
    const onValueChange = vi.fn();
    render(
      <RadioCards aria-label="Dr/Cr" options={OPTIONS} value="dr" onValueChange={onValueChange} />,
    );
    screen.getByRole('radio', { name: 'Credit' }).click();
    expect(onValueChange).toHaveBeenCalledWith('cr');
  });

  it('disables an option', () => {
    render(
      <RadioCards
        aria-label="Dr/Cr"
        options={[...OPTIONS, { value: 'both', label: 'Both', disabled: true }]}
        value="dr"
        onValueChange={() => {}}
      />,
    );
    expect(screen.getByRole('radio', { name: 'Both' })).toBeDisabled();
  });
});
