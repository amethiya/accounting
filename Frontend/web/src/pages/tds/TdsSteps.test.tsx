import { render, screen, within } from '@testing-library/react';
import { beforeAll, expect, it } from 'vitest';

import { TdsMonths, TdsSteps } from './TdsSteps.js';
import { loadTestStrings } from '../../shared/testing/loadTestStrings.js';
import { tdsSummaryFixture } from '../../shared/testing/tdsFixtures.js';
import { TranslatedTestProviders } from '../../shared/testing/TranslatedTestProviders.js';

beforeAll(() => loadTestStrings('tds'));

it('shows a finished quarter as done', () => {
  render(<TdsSteps summary={tdsSummaryFixture()} />, { wrapper: TranslatedTestProviders });
  const [record, pay, file] = screen.getAllByRole('listitem');
  expect(within(record!).getByText('All done')).toBeInTheDocument();
  expect(within(pay!).getByText('Nothing owed for this quarter')).toBeInTheDocument();
  expect(within(file!).getByText(/File Form 140/)).toBeInTheDocument();
});

it('says what is left, and what is late', () => {
  const base = tdsSummaryFixture();
  const months = base.months.map((m, i) => (i === 0 ? { ...m, tax: '1000.00', deposited: '400.00', owed: '600.00', overdue: true, interestIfPaidToday: '27.00' } : m));
  const summary = tdsSummaryFixture({ pendingCount: 2, pendingTax: '6000.00', owed: '600.00', months });
  render(
    <>
      <TdsSteps summary={summary} />
      <TdsMonths summary={summary} language="en" />
    </>,
    { wrapper: TranslatedTestProviders },
  );
  expect(screen.getByText('2 to do')).toBeInTheDocument();
  expect(screen.getAllByText('Overdue')).toHaveLength(2);
  expect(screen.getByText('July 2026')).toBeInTheDocument();
  expect(screen.getByRole('img', { name: /400.*paid of.*1,000/ })).toBeInTheDocument();
  expect(screen.getByText(/27.*interest if paid today/)).toBeInTheDocument();
});
