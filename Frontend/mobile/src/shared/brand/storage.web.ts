/** Browser preview only. */
const KEY = 'bookserp.mobile.brand';

export const brandStorage = {
  read: (): string | null => window.localStorage.getItem(KEY),
  write: (value: string): void => window.localStorage.setItem(KEY, value),
  clear: (): void => window.localStorage.removeItem(KEY),
};
