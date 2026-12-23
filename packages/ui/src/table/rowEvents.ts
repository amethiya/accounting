import type { KeyboardEvent } from 'react';

/** Enter and Space open a row or card just as a click does, unless a control inside it has the focus. */
export function openOnKey(event: KeyboardEvent<HTMLElement>, onOpen: () => void) {
  if (event.target !== event.currentTarget) return;
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    onOpen();
  }
}

/** Stops a click on a tick box or a menu from also opening the card or row it sits in. */
export const keepClick = { onClick: (event: { stopPropagation: () => void }) => event.stopPropagation() };
