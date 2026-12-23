import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { Button } from './Button.js';
import { renderWithText } from '../testing/renderWithText.js';

describe('Button', () => {
  it('renders its children', () => {
    renderWithText(<Button>Save invoice</Button>);
    expect(screen.getByRole('button', { name: 'Save invoice' })).toBeInTheDocument();
  });

  it('applies the semantic class for each variant', () => {
    const { rerender } = renderWithText(<Button variant="primary">Go</Button>);
    expect(screen.getByRole('button')).toHaveClass('bg-primary');

    rerender(<Button variant="secondary">Go</Button>);
    expect(screen.getByRole('button')).toHaveClass('bg-surface-muted');

    rerender(<Button variant="ghost">Go</Button>);
    expect(screen.getByRole('button')).toHaveClass('bg-transparent');

    rerender(<Button variant="danger">Go</Button>);
    expect(screen.getByRole('button')).toHaveClass('bg-danger');
  });

  it('applies the size class', () => {
    renderWithText(<Button size="sm">Small</Button>);
    expect(screen.getByRole('button')).toHaveClass('h-8');
  });

  it('disables and sets aria-busy while loading', () => {
    renderWithText(<Button loading>Save</Button>);
    const button = screen.getByRole('button');
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
  });

  it('warns in dev when size="icon" has no accessible name', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderWithText(
      <Button size="icon" aria-label="Delete">
        <span aria-hidden="true">x</span>
      </Button>,
    );
    expect(spy).not.toHaveBeenCalled();

    renderWithText(
      <Button size="icon">
        <span aria-hidden="true">x</span>
      </Button>,
    );
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});
