import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Spinner } from './Spinner.js';

describe('Spinner', () => {
  it('announces itself as a status region', () => {
    render(<Spinner />);
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
  });

  it('sizes via the size prop', () => {
    render(<Spinner size={24} />);
    expect(screen.getByRole('status')).toHaveStyle({ width: '24px', height: '24px' });
  });
});
