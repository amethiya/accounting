import Constants from 'expo-constants';

import { serverStorage } from './session/storage';

const DEV_API_PORT = 3200;

/** A build for trying the app before a server is hosted. The person types the server address. See app.config.js. */
export const isTestBuild = process.env.EXPO_PUBLIC_TEST_BUILD === '1';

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

/**
 * Turns what a person types into an API address, or null if it is not one. `192.168.1.5` becomes
 * `http://192.168.1.5:3200/api/v1`; a name without `http://` is taken as a hosted server, so https.
 */
export function parseServerAddress(typed: string): string | null {
  const text = typed.trim().replace(/\/+$/, '');
  const match = /^(?:(https?):\/\/)?([a-z0-9.-]+)(?::(\d{1,5}))?(\/[^\s?#]*)?$/i.exec(text);
  if (!match?.[2]) return null;
  const [, scheme, host, port, path] = match;
  const isLocal = host === 'localhost' || /^\d{1,3}(\.\d{1,3}){3}$/.test(host);
  const usedScheme = scheme?.toLowerCase() ?? (isLocal ? 'http' : 'https');
  const usedPort = port ?? (isLocal && !scheme ? String(DEV_API_PORT) : undefined);
  return `${usedScheme}://${host.toLowerCase()}${usedPort ? `:${usedPort}` : ''}${path ?? '/api/v1'}`;
}

let cached: string | null = null;
export function apiUrl(): string {
  if (isTestBuild) cached ??= serverStorage.read();
  cached ??= resolveApiUrl(process.env.EXPO_PUBLIC_API_URL, Constants.expoConfig?.hostUri, __DEV__ || isTestBuild);
  return cached;
}

/** Test builds only: the address in use, or empty before one was typed. */
export const savedServer = (): string => (isTestBuild ? serverStorage.read() ?? '' : '');

/** Test builds only. False when the text is not an address. */
export function saveServer(typed: string): boolean {
  const url = parseServerAddress(typed);
  if (!isTestBuild || !url) return false;
  serverStorage.write(url);
  cached = url;
  return true;
}
