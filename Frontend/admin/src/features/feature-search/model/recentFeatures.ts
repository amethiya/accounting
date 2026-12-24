const MAX_STORED = 8;
const keyFor = (userId: string) => `books-admin:search:recent:v1:${userId}`;

/** Feature ids only, never typed text (Q-SRCH-02 A). Blocked or corrupt storage reads as empty. */
export function readRecentFeatureIds(userId: string | undefined): string[] {
  if (!userId) return [];
  try {
    const raw = window.localStorage.getItem(keyFor(userId));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string').slice(0, MAX_STORED) : [];
  } catch {
    return [];
  }
}

export function pushRecentFeatureId(userId: string | undefined, id: string): void {
  if (!userId) return;
  try {
    const next = [id, ...readRecentFeatureIds(userId).filter((existing) => existing !== id)].slice(0, MAX_STORED);
    window.localStorage.setItem(keyFor(userId), JSON.stringify(next));
  } catch {
    // Storage blocked: Recent simply stays empty.
  }
}
