const SEEN_KEY = 'books-admin:guide:seen:v1';

/** Per-browser convenience (T-4107 D4). Blocked storage reads as "not seen" and never throws. */
export function readGuideSeen(): boolean {
  try {
    return window.localStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeGuideSeen(): void {
  try {
    window.localStorage.setItem(SEEN_KEY, '1');
  } catch {
    // Storage blocked: the cue simply returns on the next load.
  }
}
