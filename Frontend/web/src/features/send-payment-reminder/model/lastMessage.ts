/**
 * "Use my last message" (T-1727 D1): the user's own last subject and message, kept in this browser per user and company.
 * Never sent to or read from the server. Every access is guarded: storage can be missing, full or blocked.
 */
export interface LastReminderMessage {
  subject: string;
  message: string;
}

const key = (userId: string, companyId: string) => `books.reminder.last.${userId}.${companyId}`;

export function readLastMessage(userId: string | null, companyId: string | null): LastReminderMessage | null {
  if (!userId || !companyId) return null;
  try {
    const raw = window.localStorage.getItem(key(userId, companyId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LastReminderMessage>;
    if (typeof parsed.subject !== 'string' || typeof parsed.message !== 'string') return null;
    return { subject: parsed.subject, message: parsed.message };
  } catch {
    return null;
  }
}

export function writeLastMessage(userId: string | null, companyId: string | null, value: LastReminderMessage): void {
  if (!userId || !companyId) return;
  try {
    window.localStorage.setItem(key(userId, companyId), JSON.stringify(value));
  } catch {
    // Storage is a convenience only.
  }
}
