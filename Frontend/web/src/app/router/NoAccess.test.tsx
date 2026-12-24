import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RequirePermission } from './RequirePermission.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { stubRequests } from '../../shared/testing/practiceClientFixtures.js';
import { renderPage } from '../../shared/testing/renderPage.js';
import { signIn } from '../../shared/testing/yearEndFixtures.js';

const page = <RequirePermission permission="sales.view">figures</RequirePermission>;

describe('a page that cannot open', () => {
  beforeEach(() => void stubRequests({}));
  afterEach(() => vi.unstubAllGlobals());

  it('asks someone with several companies to choose one', async () => {
    signIn([]);
    useSessionStore.setState({ actingContext: null, resolvedContext: null });
    await renderPage(page, '/sales', '/sales');
    expect(await screen.findByText('Choose a company first')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Switch company or practice' })).toBeInTheDocument();
  });

  it('says there is no access inside a company', async () => {
    signIn(['masters.view']);
    await renderPage(page, '/sales', '/sales');
    expect(await screen.findByText("You don't have access to this area")).toBeInTheDocument();
  });
});
