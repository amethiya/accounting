import Constants from 'expo-constants';

const DEV_API_PORT = 3200;

/**
 * Where the API lives. A real build must set `EXPO_PUBLIC_API_URL`. In development it falls back to the
 * computer running `expo start`, because `localhost` on a phone means the phone.
 */
export function resolveApiUrl(configured: string | undefined, devHost: string | undefined, isDev: boolean): string {
  if (configured) return configured.replace(/\/+$/, '');
  if (!isDev) throw new Error('EXPO_PUBLIC_API_URL must be set for a release build.');
  const host = devHost?.split(':')[0] || 'localhost';
  return `http://${host}:${DEV_API_PORT}/api/v1`;
}

let cached: string | null = null;
export function apiUrl(): string {
  cached ??= resolveApiUrl(process.env.EXPO_PUBLIC_API_URL, Constants.expoConfig?.hostUri, __DEV__);
  return cached;
}
