import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { usePermission } from './usePermission.js';
import { useSessionStore } from '../model/session.store.js';
import { resetSessionForTest } from '../testing/sessionTestUtils.js';

/**
 * T-0208 ticket test list — "usePermission / <Can>": a held permission key
 * renders (resolves `true`); an unheld key doesn't; an unknown key doesn't;
 * no session at all doesn't.
 */
describe('usePermission', () => {
  beforeEach(() => {
    resetSessionForTest();
  });

  it('resolves true for a permission held by the session', () => {
    useSessionStore.setState({ status: 'authenticated', permissions: ['sales.create', 'sales.view'] });
    const { result } = renderHook(() => usePermission('sales.create'));
    expect(result.current).toBe(true);
  });

  it('resolves false for a permission not held by the session', () => {
    useSessionStore.setState({ status: 'authenticated', permissions: ['sales.view'] });
    const { result } = renderHook(() => usePermission('sales.create'));
    expect(result.current).toBe(false);
  });

  it('resolves false for a key unknown to the permission system', () => {
    useSessionStore.setState({ status: 'authenticated', permissions: ['sales.create'] });
    const { result } = renderHook(() => usePermission('not.a.real.permission'));
    expect(result.current).toBe(false);
  });

  it('resolves false for an undefined or empty key', () => {
    useSessionStore.setState({ status: 'authenticated', permissions: ['sales.create'] });
    expect(renderHook(() => usePermission(undefined)).result.current).toBe(false);
    expect(renderHook(() => usePermission(null)).result.current).toBe(false);
    expect(renderHook(() => usePermission('')).result.current).toBe(false);
  });

  it('resolves false when there is no session at all', () => {
    useSessionStore.setState({ status: 'anonymous', permissions: [] });
    const { result } = renderHook(() => usePermission('sales.create'));
    expect(result.current).toBe(false);
  });

  it('resolves false while bootstrapping even if a stale permissions array is present', () => {
    useSessionStore.setState({ status: 'bootstrapping', permissions: ['sales.create'] });
    const { result } = renderHook(() => usePermission('sales.create'));
    expect(result.current).toBe(false);
  });
});
