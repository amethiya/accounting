import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { usePickedOptions } from './usePickedOptions.js';

describe('usePickedOptions', () => {
  it('names an id once its record was picked, and falls back before that', () => {
    const { result } = renderHook(() => usePickedOptions((id) => ({ id, name: 'Chosen' })));
    expect(result.current.find(null)).toBeNull();
    expect(result.current.find('7')).toEqual({ id: '7', name: 'Chosen' });
    act(() => result.current.remember({ id: '7', name: 'Acme' }));
    expect(result.current.find('7')).toEqual({ id: '7', name: 'Acme' });
  });
});
