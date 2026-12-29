import { render, screen } from '@testing-library/react';
import { Landmark } from 'lucide-react';
import { beforeAll, describe, expect, it } from 'vitest';

import { KpiTile } from './KpiTile.js';
import { loadTestStrings } from '../../../shared/testing/loadTestStrings.js';
import { TranslatedTestProviders } from '../../../shared/testing/TranslatedTestProviders.js';

const bar = (label: string) => screen.getByText(label).closest('div')!.parentElement!.querySelector<HTMLElement>('[aria-hidden] > div')!;

describe('KpiTile', () => {
  beforeAll(() => loadTestStrings('dashboard'));

  it('shows the figure with a bar for each part, measured against the largest', () => {
    render(
      <TranslatedTestProviders>
        <KpiTile
          label="Cash and bank"
          icon={Landmark}
          amount="196523.50"
          parts={[
            { label: 'Bank', amount: '200000.00' },
            { label: 'Cash', amount: '-50000.00' },
            { label: 'Petty', amount: '1.00' },
            { label: 'Other', amount: '0.00' },
          ]}
        />
      </TranslatedTestProviders>,
    );
    // Paise show only when there are any.
    expect(screen.getByText('₹1,96,523.50')).toBeInTheDocument();
    expect(screen.getByText('₹2,00,000')).toBeInTheDocument();
    expect(['Bank', 'Cash', 'Petty', 'Other'].map((label) => bar(label).style.width)).toEqual(['100%', '25%', '2%', '0%']);
  });

  it('shows the hint in place of the bars when there is nothing yet', () => {
    render(
      <TranslatedTestProviders>
        <KpiTile label="Sales" icon={Landmark} amount="0.00" parts={[{ label: 'Gross', amount: '0.00' }]} hint="No sales yet" changePct={null} />
      </TranslatedTestProviders>,
    );
    expect(screen.getByText('No sales yet')).toBeInTheDocument();
    expect(screen.queryByText('Gross')).not.toBeInTheDocument();
  });
});
