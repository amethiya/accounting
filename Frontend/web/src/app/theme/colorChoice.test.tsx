import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { applyBrandVisuals } from './applyRuntimeBrand.js';
import { EMPTY_META } from './runtimeBrand.js';
import { ColorsSheet } from '../../features/switch-colors/index.js';
import { COLOR_CHOICE_STORAGE_KEY, readColorChoice } from '../../shared/lib/color-choice.js';
import { useColorChoiceStore } from '../../shared/model/color-choice.store.js';
import { loadTestStrings } from '../../shared/testing/loadTestStrings.js';
import { TEST_BRAND } from '../../shared/testing/testBrand.js';
import { TranslatedTestProviders } from '../../shared/testing/TranslatedTestProviders.js';

const paint = () => applyBrandVisuals({ brandId: null, version: null, isPartner: false, brand: TEST_BRAND, meta: EMPTY_META });
const css = () => document.getElementById('brand-theme')?.textContent ?? '';

describe('colours a person chooses (T-7003)', () => {
  beforeAll(() => loadTestStrings());
  beforeEach(() => {
    window.localStorage.clear();
    useColorChoiceStore.setState({ choice: 'standard' });
  });

  it('offers the standard look and ten combinations, changes the page at once, remembers it, and goes back', async () => {
    const stop = useColorChoiceStore.subscribe(paint);
    paint();
    const standard = css();
    const onClose = vi.fn();
    render(
      <TranslatedTestProviders>
        <ColorsSheet onClose={onClose} />
      </TranslatedTestProviders>,
    );
    expect(screen.getAllByRole('button', { pressed: false })).toHaveLength(10);
    expect(screen.getByRole('button', { name: 'Standard' })).toHaveAttribute('aria-pressed', 'true');

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Bank navy and brass' }));
    expect(screen.getByRole('button', { name: 'Bank navy and brass' })).toHaveAttribute('aria-pressed', 'true');
    expect(css()).not.toBe(standard);
    // Light and dark are both in the new sheet of colours, and paid, overdue and so on keep theirs.
    expect(css().match(/--color-primary: #/g)).toHaveLength(2);
    expect(css()).toContain(`--color-danger: ${TEST_BRAND.colors.danger};`);
    expect(readColorChoice()).toBe('navyBrass');

    await user.click(screen.getByRole('button', { name: 'Standard' }));
    expect(css()).toBe(standard);
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalled();
    stop();
  });

  it('opens in the standard look when what was saved is unknown', () => {
    window.localStorage.setItem(COLOR_CHOICE_STORAGE_KEY, 'neon');
    expect(readColorChoice()).toBe('standard');
  });
});
