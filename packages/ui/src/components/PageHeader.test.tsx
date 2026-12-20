import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Button } from './Button.js';
import { PageHeader } from './PageHeader.js';

describe('PageHeader', () => {
  it('renders the title, description and actions', () => {
    render(
      <PageHeader title="Masters" description="Reference data" actions={<Button>New</Button>} />,
    );
    expect(screen.getByRole('heading', { name: 'Masters' })).toBeInTheDocument();
    expect(screen.getByText('Reference data')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New' })).toBeInTheDocument();
  });
});
