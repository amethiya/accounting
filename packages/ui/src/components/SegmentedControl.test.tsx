import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { SegmentedControl } from './SegmentedControl.js';

const OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
];

describe('SegmentedControl', () => {
  it('exposes role=radiogroup and a radio per option', () => {
    render(
      <SegmentedControl
        aria-label="Status"
        options={OPTIONS}
        value="all"
        onValueChange={() => {}}
      />,
    );
    expect(screen.getByRole('radiogroup', { name: 'Status' })).toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(screen.getByRole('radio', { name: 'All' })).toBeChecked();
  });

  it('calls onValueChange when a different option is chosen', () => {
    const onValueChange = vi.fn();
    render(
      <SegmentedControl
        aria-label="Status"
        options={OPTIONS}
        value="all"
        onValueChange={onValueChange}
      />,
    );
    screen.getByRole('radio', { name: 'Active' }).click();
    expect(onValueChange).toHaveBeenCalledWith('active');
  });
});
