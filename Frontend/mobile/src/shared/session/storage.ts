import * as SecureStore from 'expo-secure-store';

/** The phone's encrypted keystore. Only what is needed to resume lives here (see `StoredSession`). */
const KEY = 'bookserp.session';

export const sessionStorage = {
  read: (): Promise<string | null> => SecureStore.getItemAsync(KEY),
  write: (value: string): Promise<void> =>
    SecureStore.setItemAsync(KEY, value, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }),
  clear: (): Promise<void> => SecureStore.deleteItemAsync(KEY),
};
