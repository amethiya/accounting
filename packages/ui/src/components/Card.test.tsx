import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './Card.js';

describe('Card', () => {
  it('renders its parts with the surface token classes', () => {
    render(
      <Card>
        <CardHeader>
          <CardTitle>Customer</CardTitle>
          <CardDescription>Acme Traders</CardDescription>
        </CardHeader>
        <CardContent>Body</CardContent>
      </Card>,
    );
    expect(screen.getByText('Customer')).toBeInTheDocument();
    expect(screen.getByText('Acme Traders')).toBeInTheDocument();
    expect(screen.getByText('Body').closest('div')?.parentElement).toHaveClass(
      'bg-surface',
      'border-border',
    );
  });
});
