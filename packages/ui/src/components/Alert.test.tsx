import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Alert } from './Alert.js';

describe('Alert', () => {
  it('uses role=alert for danger', () => {
    render(<Alert tone="danger" title="Save failed" />);
    expect(screen.getByRole('alert')).toHaveTextContent('Save failed');
  });

  it('uses role=status for non-danger tones', () => {
    render(<Alert tone="info" title="Heads up" description="Some rows were skipped" />);
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Heads up');
    expect(status).toHaveTextContent('Some rows were skipped');
  });
});
