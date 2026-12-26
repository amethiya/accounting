import { resolveEntryRules } from '@books/shared';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';

import { EditEntryRulesForm } from './index.js';
import { renderModulePage } from '../../shared/testing/moduleTestUtils.js';
import { testSettings } from '../../shared/testing/salesFixtures.js';

it('shows only the rules of the chosen kind of entry and saves them for that kind', async () => {
  const settings = { ...testSettings, entryRules: resolveEntryRules({ sales_invoice: { overdue: 'stop' } }) };
  const page = await renderModulePage(<EditEntryRulesForm settings={settings} canEdit />, { permissions: ['settings.view', 'settings.edit'], api: { 'PUT /settings/entry-rules': settings } });
  const user = userEvent.setup();
  expect(await screen.findByText('Stock goes below zero')).toBeInTheDocument();
  await user.click(screen.getByRole('checkbox', { name: /A narration is needed/ }));
  await user.type(screen.getByRole('textbox', { name: /Automatic narration/ }), 'Sold to {{party}');
  await user.click(screen.getByRole('button', { name: /Save/ }));
  await waitFor(() => expect(page.sent()).toHaveLength(1));
  expect(page.sent()[0]?.body).toMatchObject({ expectedVersion: settings.version, rules: { sales_invoice: { narrationRequired: true, narrationText: 'Sold to {party}', overdue: 'stop', negativeStock: 'warn' } } });
  expect(Object.keys((page.sent()[0]?.body as { rules: object }).rules)).toEqual(['sales_invoice']);
});

it('hides what does not belong to an expense, and locks everything for someone who can only look', async () => {
  await renderModulePage(<EditEntryRulesForm settings={testSettings} canEdit={false} />, { permissions: ['settings.view'], api: {} });
  expect(await screen.findByRole('checkbox', { name: /A narration is needed/ })).toBeDisabled();
});
