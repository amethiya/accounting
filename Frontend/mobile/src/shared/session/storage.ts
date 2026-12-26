import * as SecureStore from 'expo-secure-store';

/** The phone's encrypted keystore. Only what is needed to resume lives here (see `StoredSession`). */
const KEY = 'bookserp.session';

export const sessionStorage = {
  read: (): Promise<string | null> => SecureStore.getItemAsync(KEY),
  write: (value: string): Promise<void> =>
    SecureStore.setItemAsync(KEY, value, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }),
  clear: (): Promise<void> => SecureStore.deleteItemAsync(KEY),
};

/** Small choices of this phone. Read at once when the app opens, so the lock is up before anything shows. */
export type Preference = 'lock' | 'alerts' | 'language' | 'camera' | 'sender';

export const preferences = {
  read: (key: Preference): string | null => SecureStore.getItem(`bookserp.${key}`),
  write: (key: Preference, value: string): void => SecureStore.setItem(`bookserp.${key}`, value, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }),
};

/** The server address typed into a test build. Not a secret; kept here so the app needs no second store. */
const SERVER_KEY = 'bookserp.server';

export const serverStorage = {
  read: (): string | null => SecureStore.getItem(SERVER_KEY),
  write: (value: string): void => SecureStore.setItem(SERVER_KEY, value),
};
