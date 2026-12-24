const EVENT = 'books-admin:feature-search:open';

/** Asks the shell's feature search palette to open (e.g. from the guide panel's "Search all features"). */
export function requestFeatureSearch(): void {
  window.dispatchEvent(new CustomEvent(EVENT));
}

export function onFeatureSearchRequest(listener: () => void): () => void {
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}
