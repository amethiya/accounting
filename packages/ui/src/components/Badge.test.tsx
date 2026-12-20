import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Badge, StatusBadge } from './Badge.js';

describe('Badge', () => {
  it('applies the tone class', () => {
    render(<Badge variant="success">Ready</Badge>);
    expect(screen.getByText('Ready')).toHaveClass('bg-success-subtle', 'text-success');
  });
});

describe('StatusBadge', () => {
  it('shows Active in success tone', () => {
    render(<StatusBadge status="active" />);
    expect(screen.getByText('Active')).toHaveClass('bg-success-subtle', 'text-success');
  });

  it('shows Inactive in neutral tone', () => {
    render(<StatusBadge status="inactive" />);
    expect(screen.getByText('Inactive')).toHaveClass('bg-surface-muted', 'text-text-muted');
  });
});
