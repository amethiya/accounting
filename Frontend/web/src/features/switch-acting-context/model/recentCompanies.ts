/** The last companies this person opened, on this browser. Only a shortcut: opening one still goes through the server's checks. */
export interface RecentCompany {
  id: string;
  name: string;
}

const MAX = 6;
const keyOf = (userId: string) => `books:recent-companies:${userId}:v1`;

export function readRecentCompanies(userId: string): RecentCompany[] {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(keyOf(userId)) ?? '[]');
    if (!Array.isArray(raw)) return [];
    return raw.filter((r): r is RecentCompany => typeof r === 'object' && r !== null && typeof (r as RecentCompany).id === 'string' && typeof (r as RecentCompany).name === 'string').slice(0, MAX);
  } catch {
    return [];
  }
}

function write(userId: string, list: RecentCompany[]): void {
  try {
    window.localStorage.setItem(keyOf(userId), JSON.stringify(list.slice(0, MAX)));
  } catch {
    // Storage is full or blocked: the list is a convenience only.
  }
}

export const rememberCompany = (userId: string, company: RecentCompany): void => write(userId, [company, ...readRecentCompanies(userId).filter((c) => c.id !== company.id)]);
export const forgetCompany = (userId: string, id: string): void => write(userId, readRecentCompanies(userId).filter((c) => c.id !== id));
