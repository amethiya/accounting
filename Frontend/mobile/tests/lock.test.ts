import * as LocalAuthentication from 'expo-local-authentication';
import { AppState } from 'react-native';
import type { AppStateStatus } from 'react-native';

import { LOCK_AFTER_MS, setLock, startLock, unlock, useLock } from '../src/shared/phone/lock';
import { preferences } from '../src/shared/session/storage';

let move: (state: AppStateStatus) => void;
let clock = 1_000_000;
beforeEach(() => {
  jest.spyOn(Date, 'now').mockImplementation(() => clock);
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, listener) => {
    move = listener;
    return { remove: () => undefined } as ReturnType<typeof AppState.addEventListener>;
  });
});
afterEach(() => jest.restoreAllMocks());

const away = (ms: number) => {
  move('background');
  clock += ms;
  move('active');
};

it('is off until the person turns it on', () => {
  startLock();
  expect(useLock.getState()).toEqual({ on: false, locked: false });
  away(LOCK_AFTER_MS * 10);
  expect(useLock.getState().locked).toBe(false);
});

it('locks when the app opens and after a minute away, not after a photo', async () => {
  preferences.write('lock', 'on');
  startLock();
  expect(useLock.getState().locked).toBe(true);
  await unlock('p', 'c');
  expect(useLock.getState().locked).toBe(false);
  away(20_000);
  expect(useLock.getState().locked).toBe(false);
  away(LOCK_AFTER_MS + 1);
  expect(useLock.getState().locked).toBe(true);
});

it('stays locked, and stays on, for someone who cannot unlock the phone', async () => {
  preferences.write('lock', 'on');
  startLock();
  (LocalAuthentication.authenticateAsync as jest.Mock).mockResolvedValue({ success: false, error: 'user_cancel' });
  await unlock('p', 'c');
  await setLock(false, 'p', 'c');
  expect(useLock.getState()).toEqual({ on: true, locked: true });
  expect(preferences.read('lock')).toBe('on');
});
