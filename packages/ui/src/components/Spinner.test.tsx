import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Spinner } from './Spinner.js';
import { renderWithText } from '../testing/renderWithText.js';

describe('Spinner', () => {
  it('announces itself as a status region', () => {
    renderWithText(<Spinner />);
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
  });

  it('sizes via the size prop', () => {
    renderWithText(<Spinner size={24} />);
    expect(screen.getByRole('status')).toHaveStyle({ width: '24px', height: '24px' });
  });
});
