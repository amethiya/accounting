import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { FormField } from './FormField.js';
import { Input } from './Input.js';

describe('FormField', () => {
  it('wires the label to the control', () => {
    render(
      <FormField label="Name">
        <Input />
      </FormField>,
    );
    expect(screen.getByLabelText('Name')).toBeInTheDocument();
  });

  it('wires aria-describedby to the hint and aria-invalid to the error', () => {
    render(
      <FormField label="GSTIN" hint="15 characters" error="Invalid GSTIN">
        <Input />
      </FormField>,
    );
    const control = screen.getByLabelText('GSTIN');
    expect(control).toHaveAttribute('aria-invalid', 'true');
    const describedBy = control.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    // Only the error is shown once both hint and error are present (hint is suppressed).
    expect(screen.getByText('Invalid GSTIN')).toBeInTheDocument();
    expect(screen.queryByText('15 characters')).not.toBeInTheDocument();
    describedBy!.split(' ').forEach((id) => {
      expect(document.getElementById(id)).not.toBeNull();
    });
  });

  it('shows the hint when there is no error', () => {
    render(
      <FormField label="Code" hint="Optional">
        <Input />
      </FormField>,
    );
    expect(screen.getByText('Optional')).toBeInTheDocument();
  });

  it('marks the control as required', () => {
    render(
      <FormField label="Name" required>
        <Input />
      </FormField>,
    );
    expect(screen.getByLabelText(/Name/)).toHaveAttribute('aria-required', 'true');
  });
});
