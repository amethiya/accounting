import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Button } from './Button.js';
import { EmptyState } from './EmptyState.js';

describe('EmptyState', () => {
  it('renders title, description and the action', () => {
    render(
      <EmptyState
        title="No customers yet"
        description="Create your first customer to get started."
        action={<Button>New customer</Button>}
      />,
    );
    expect(screen.getByText('No customers yet')).toBeInTheDocument();
    expect(screen.getByText('Create your first customer to get started.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New customer' })).toBeInTheDocument();
  });
});
