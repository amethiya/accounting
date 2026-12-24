import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Skeleton } from './Skeleton.js';

describe('Skeleton', () => {
  it('pulses and respects prefers-reduced-motion', () => {
    const { container } = render(<Skeleton className="h-4 w-20" />);
    const el = container.firstElementChild!;
    expect(el).toHaveClass('animate-pulse', 'motion-reduce:animate-none', 'bg-surface-muted');
  });
});
