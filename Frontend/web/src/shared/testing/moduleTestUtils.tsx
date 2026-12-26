import type { ItemResponse, PartyResponse } from '@books/shared';
import { render, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { expect, vi } from 'vitest';

import { jsonResponse, resetSessionForTest, TEST_USER } from './sessionTestUtils.js';
import { TEST_BRAND } from './testBrand.js';
import { TranslatedTestProviders } from './TranslatedTestProviders.js';
import { i18n, initI18n } from '../i18n/index.js';
import { useSessionStore } from '../model/session.store.js';

export interface SentRequest {
  method: string;
  /** Path after `/api/v1`, without the query. */
  path: string;
  query: URLSearchParams;
  body: unknown;
}

type Answer = unknown | ((request: SentRequest) => unknown);

/** Wraps an answer that is a refusal, shaped as the API sends it. */
export const refusal = (status: number, code: string, reason: string, extra: object = {}): Response =>
  jsonResponse(status, { error: { code, reason, message: reason, ...extra } });

export interface RenderedModulePage {
  /** Every call the page made, oldest first. */
  requests: SentRequest[];
  /** The calls that change something. */
  sent: () => SentRequest[];
}

/**
 * Renders one specialist page signed in with the given permissions. `api` maps `METHOD /path` to the answer; a call the
 * test did not expect fails with 404, so a typo in a path cannot pass unnoticed.
 */
export async function renderModulePage(
  element: ReactElement,
  { permissions, api, path = '/', route = path }: { permissions: string[]; api: Record<string, Answer>; path?: string; route?: string },
): Promise<RenderedModulePage> {
  resetSessionForTest();
  window.localStorage.clear();
  if (!i18n.isInitialized) await initI18n({ brand: TEST_BRAND });
  useSessionStore.setState({
    status: 'authenticated',
    accessToken: 'token',
    user: TEST_USER,
    permissions,
    activeCompanyId: '00000000-0000-4000-8000-000000000001',
  });
  // A wide screen, so tables show as tables and filters sit in the row.
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('min-width'),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  const requests: SentRequest[] = [];
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    const request: SentRequest = {
      method: init?.method ?? 'GET',
      path: url.pathname.replace(/^.*\/api\/v1/, ''),
      query: url.searchParams,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    };
    requests.push(request);
    const answer = api[`${request.method} ${request.path}`];
    if (answer === undefined) return refusal(404, 'NOT_FOUND', 'MODULE_RECORD_NOT_FOUND');
    const value: unknown = typeof answer === 'function' ? (answer as (r: SentRequest) => unknown)(request) : answer;
    return value instanceof Response ? value : jsonResponse(200, value);
  });
  render(
    <TranslatedTestProviders>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path={route} element={element} />
          <Route path="*" element={<div data-testid="elsewhere">elsewhere</div>} />
        </Routes>
      </MemoryRouter>
    </TranslatedTestProviders>,
  );
  await waitFor(() => expect(document.body.textContent).not.toBe(''));
  return { requests, sent: () => requests.filter((r) => r.method !== 'GET') };
}

/** One page of a list answer. */
export const onePage = <T,>(data: T[]) => ({ data, page: 1, pageSize: 100, total: data.length, totalPages: 1 });

/** An item as `GET /masters/items` answers it. */
export const testItem = (id: string, name: string, over: Partial<ItemResponse> = {}): ItemResponse => ({
  id,
  name,
  code: null,
  itemType: 'goods',
  unit: 'NOS',
  hsnCode: null,
  taxRateId: null,
  saleRate: null,
  purchaseRate: null,
  openingStock: '0',
  openingStockRate: null,
  reorderLevel: '0',
  tracking: 'none',
  tracksExpiry: false,
  alias: null,
  barcode: null,
  description: null,
  groupId: null,
  groupName: null,
  categoryId: null,
  categoryName: null,
  maxStock: '0',
  altUnit: null,
  altUnitFactor: null,
  altBarcode: null,
  schemeBuyQuantity: null,
  schemeFreeQuantity: null,
  ratesVisible: { cost: true, sale: true },
  status: 'active',
  isSystem: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...over,
});

/** A customer or supplier as `GET /masters/parties` answers it. */
export const testParty = (id: string, name: string, over: Partial<PartyResponse> = {}): PartyResponse => ({
  id,
  name,
  partyType: 'both',
  legalName: null,
  alias: null,
  uin: null,
  cin: null,
  udyamNumber: null,
  bankName: null,
  bankAccountNumber: null,
  bankIfsc: null,
  gstin: null,
  pan: null,
  stateCode: '27',
  phone: null,
  email: null,
  addressLine1: null,
  addressLine2: null,
  city: null,
  pincode: null,
  openingBalance: '0',
  openingDrCr: 'dr',
  creditDays: null,
  creditLimit: null,
  ledgerId: null,
  status: 'active',
  isSystem: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...over,
});
