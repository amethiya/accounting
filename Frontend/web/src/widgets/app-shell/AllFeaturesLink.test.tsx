import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeAll, describe, expect, it } from 'vitest';

import { AllFeaturesLink } from './AllFeaturesLink.js';
import { loadTestStrings } from '../../shared/testing/loadTestStrings.js';
import { TranslatedTestProviders } from '../../shared/testing/TranslatedTestProviders.js';
import { TooltipProvider } from '../../shared/ui/index.js';

describe('AllFeaturesLink', () => {
  beforeAll(() => loadTestStrings('shell'));

  it('keeps its icon centred in the collapsed rail, inside its tooltip', () => {
    render(
      <TranslatedTestProviders>
        <TooltipProvider>
          <MemoryRouter initialEntries={['/features']}>
            <AllFeaturesLink collapsed />
          </MemoryRouter>
        </TooltipProvider>
      </TranslatedTestProviders>,
    );
    const link = screen.getByRole('link');
    expect([...link.classList]).toEqual(expect.arrayContaining(['flex', 'w-full', 'justify-center', 'bg-sidebar-hover']));
    expect(link).toHaveAttribute('aria-current', 'page');
  });
});
