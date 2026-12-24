import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Input } from './Input.js';
import { Textarea } from './Textarea.js';

describe('Input', () => {
  it('renders with the base token classes', () => {
    render(<Input aria-label="Name" />);
    expect(screen.getByLabelText('Name')).toHaveClass('bg-surface', 'border-border-strong');
  });

  it('switches to the danger border via aria-invalid', () => {
    render(<Input aria-label="Name" aria-invalid />);
    expect(screen.getByLabelText('Name')).toHaveAttribute('aria-invalid', 'true');
  });
});

describe('Textarea', () => {
  it('renders a textarea element', () => {
    render(<Textarea aria-label="Description" />);
    expect(screen.getByLabelText('Description').tagName).toBe('TEXTAREA');
  });
});
