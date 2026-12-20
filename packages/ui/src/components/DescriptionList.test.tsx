import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { DescriptionList } from './DescriptionList.js';

describe('DescriptionList', () => {
  it('renders each label/value pair', () => {
    render(
      <DescriptionList
        items={[
          { label: 'GSTIN', value: '27AAAAA0000A1Z5' },
          { label: 'PAN', value: 'AAAAA0000A' },
        ]}
      />,
    );
    expect(screen.getByText('GSTIN')).toBeInTheDocument();
    expect(screen.getByText('27AAAAA0000A1Z5')).toBeInTheDocument();
    expect(screen.getByText('PAN')).toBeInTheDocument();
    expect(screen.getByText('AAAAA0000A')).toBeInTheDocument();
  });
});
