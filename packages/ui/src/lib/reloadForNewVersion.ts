const KEY = 'reloaded-for-new-version-at';
/** A second failure this soon after a reload is not an old page: the file is really missing. */
const ONCE_PER_MS = 30_000;

/**
 * Pages load on demand, and a release replaces their files. A tab left open over a release then asks for a file that is
 * gone, and the page crashes. Vite reports that as `vite:preloadError`: load the new version instead, once.
 */
export function reloadForNewVersion(target: Window = window, reload: () => void = () => target.location.reload()): void {
  target.addEventListener('vite:preloadError', (event) => {
    const last = Number(target.sessionStorage.getItem(KEY) ?? 0);
    if (Date.now() - last < ONCE_PER_MS) return;
    target.sessionStorage.setItem(KEY, String(Date.now()));
    event.preventDefault();
    reload();
  });
}
