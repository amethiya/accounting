import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { SearchInput } from './SearchInput.js';

describe('SearchInput', () => {
  it('is a controlled type=search input', () => {
    render(<SearchInput value="acme" onChange={() => {}} aria-label="Search" />);
    expect(screen.getByRole('searchbox', { name: 'Search' })).toHaveValue('acme');
  });

  it('calls onChange as the caller types', () => {
    const onChange = vi.fn();
    render(<SearchInput value="" onChange={onChange} aria-label="Search" />);
    const input = screen.getByRole('searchbox', { name: 'Search' });
    fireEvent.change(input, { target: { value: 'a' } });
    expect(onChange).toHaveBeenCalledWith('a');
  });

  it('shows a clear button only when there is a value, which clears it', () => {
    const onChange = vi.fn();
    const { rerender } = render(<SearchInput value="" onChange={onChange} aria-label="Search" />);
    expect(screen.queryByRole('button', { name: 'Clear search' })).not.toBeInTheDocument();

    rerender(<SearchInput value="acme" onChange={onChange} aria-label="Search" />);
    screen.getByRole('button', { name: 'Clear search' }).click();
    expect(onChange).toHaveBeenCalledWith('');
  });
});
