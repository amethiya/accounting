import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { BarChart } from './CartesianChart.js';
import { ChartLegend } from './chartCommon.js';

describe('the table every chart carries for screen readers', () => {
  it('says there is no figure where a row leaves a series out, which is not zero', () => {
    render(
      <BarChart
        data={[{ month: 'Nov', now: 5, before: 0 }, { month: 'Dec', before: 3 }]}
        categoryKey="month"
        series={[{ key: 'now', label: 'Now' }, { key: 'before', label: 'Before' }]}
        valueFormatter={(v) => `${v} rupees`}
        axisFormatter={(v) => `${v}`}
        ariaLabel="Sales"
      />,
    );
    const table = screen.getByRole('table', { name: 'Sales' });
    expect(within(table).getByRole('row', { name: /Nov/ })).toHaveTextContent('5 rupees0 rupees');
    expect(within(table).getByRole('row', { name: /Dec/ })).toHaveTextContent('–3 rupees');
  });
});

describe('ChartLegend', () => {
  it('names each colour, in the order the chart uses them', () => {
    render(<ChartLegend items={[{ key: 'a', label: 'Cash', value: '₹5' }, { key: 'b', label: 'Late', color: 'danger' }]} />);
    const [cash, late] = screen.getAllByRole('listitem');
    expect(cash).toHaveTextContent('Cash₹5');
    expect(cash!.querySelector('[aria-hidden]')).toHaveStyle({ backgroundColor: 'var(--color-chart-1)' });
    expect(late!.querySelector('[aria-hidden]')).toHaveStyle({ backgroundColor: 'var(--color-danger)' });
  });
});
