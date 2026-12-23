import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it } from 'vitest';

import { MultiSelect } from './MultiSelect.js';
import { renderWithText } from '../testing/renderWithText.js';

const OPTIONS = ['Sharma Traders', 'Kaveri Electricals', 'Mehta Builders'].map((label) => ({ value: label, label }));

function Field() {
  const [value, setValue] = useState<string[]>(['Mehta Builders']);
  return <MultiSelect aria-label="Customers" addLabel="Add customer" options={OPTIONS} value={value} onValueChange={setValue} />;
}

it('adds several without closing, and takes one out by its tag', async () => {
  renderWithText(<Field />);
  await userEvent.click(screen.getByRole('button', { name: 'Add customer' }));
  await userEvent.click(screen.getByRole('button', { name: 'Sharma Traders' }));
  await userEvent.click(screen.getByRole('button', { name: 'Kaveri Electricals' }));
  expect(screen.getAllByRole('option', { selected: true })).toHaveLength(3);
  await userEvent.click(screen.getByRole('button', { name: 'Remove Mehta Builders', hidden: true }));
  expect(screen.queryByText('Mehta Builders', { ignore: '[role=listbox] *' })).toBeNull();
});
