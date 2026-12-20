import '@testing-library/jest-dom/vitest';

import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Vitest runs with `globals: false`, so Testing Library's automatic cleanup
// (which hooks a global afterEach) never registers. Without this, rendered
// trees accumulate across tests in a file and queries like getByRole fail with
// "Found multiple elements".
afterEach(cleanup);

// jsdom doesn't implement these, but Radix (Dialog/Sheet, DropdownMenu, Select,
// Popover) calls them during pointer/scroll handling. Stub them so component
// tests don't crash (mirrors packages/ui/src/setupTests.ts — T-0311 WP-D pulled
// Radix-backed components from packages/ui into this app's shell).
//
// Guarded on `typeof Element !== 'undefined'`: some suites in this app opt out
// of jsdom with a `// @vitest-environment node` docblock (e.g.
// shared/api/client.test.ts), and this file's setup still runs for them —
// there is no DOM at all in that environment, so there is nothing to patch.
if (typeof Element !== 'undefined') {
  if (!Element.prototype.hasPointerCapture) {
    Element.prototype.hasPointerCapture = () => false;
  }
  if (!Element.prototype.setPointerCapture) {
    Element.prototype.setPointerCapture = () => {};
  }
  if (!Element.prototype.releasePointerCapture) {
    Element.prototype.releasePointerCapture = () => {};
  }
  if (!Element.prototype.scrollIntoView) {
    Element.prototype.scrollIntoView = () => {};
  }
}
if (typeof window !== 'undefined' && typeof window.ResizeObserver === 'undefined') {
  class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  window.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
}
