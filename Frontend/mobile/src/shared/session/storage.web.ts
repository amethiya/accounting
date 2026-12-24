/** Browser preview only (`pnpm web`), used to test the screens: the session ends with the tab. */
const KEY = 'bookserp.mobile.session';

export const sessionStorage = {
  read: (): Promise<string | null> => Promise.resolve(window.sessionStorage.getItem(KEY)),
  write: (value: string): Promise<void> => Promise.resolve(window.sessionStorage.setItem(KEY, value)),
  clear: (): Promise<void> => Promise.resolve(window.sessionStorage.removeItem(KEY)),
};

const SERVER_KEY = 'bookserp.mobile.server';

export const serverStorage = {
  read: (): string | null => window.localStorage.getItem(SERVER_KEY),
  write: (value: string): void => window.localStorage.setItem(SERVER_KEY, value),
};

export const preferences = {
  read: (key: string): string | null => window.localStorage.getItem(`bookserp.mobile.${key}`),
  write: (key: string, value: string): void => window.localStorage.setItem(`bookserp.mobile.${key}`, value),
};
