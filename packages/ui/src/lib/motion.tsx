const ROW_SETTLE = '[transition:background-color_calc(var(--motion-duration-slower)*4)_var(--motion-ease-standard)]';

/**
 * "Just changed" table rows: apply `rowChangedClass` on the changed row, then swap to
 * `rowSettledClass` a frame later; the background eases from `bg-primary-subtle` back to
 * transparent over slower x 4. Colour only, rows never move.
 */
export const rowChangedClass = `bg-primary-subtle ${ROW_SETTLE}`;
export const rowSettledClass = `bg-transparent ${ROW_SETTLE}`;
