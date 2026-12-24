import * as LocalAuthentication from 'expo-local-authentication';
import { AppState, Platform } from 'react-native';
import { create } from 'zustand';

import { preferences } from '../session/storage';

/** A quick look at another app, or taking a photo, does not ask for the finger again. */
export const LOCK_AFTER_MS = 60_000;

interface LockState {
  /** The choice belongs to this phone, not to the account. */
  on: boolean;
  locked: boolean;
}
export const useLock = create<LockState>(() => ({ on: false, locked: false }));

/** Reads the choice before the first screen shows, so nothing is visible behind the lock. */
export function startLock(): () => void {
  const on = Platform.OS !== 'web' && preferences.read('lock') === 'on';
  useLock.setState({ on, locked: on });
  let leftAt: number | null = null;
  const subscription = AppState.addEventListener('change', (state) => {
    if (state === 'background') leftAt = Date.now();
    if (state !== 'active' || leftAt === null) return;
    if (useLock.getState().on && Date.now() - leftAt > LOCK_AFTER_MS) useLock.setState({ locked: true });
    leftAt = null;
  });
  return () => subscription.remove();
}

/** False on a phone without a fingerprint, face or PIN: there would be nothing to unlock with. */
export const canLock = async (): Promise<boolean> => Platform.OS !== 'web' && (await LocalAuthentication.getEnrolledLevelAsync()) !== LocalAuthentication.SecurityLevel.NONE;

/** Finger or face, with the phone's own PIN as the way out. */
const ask = async (promptMessage: string, cancelLabel: string): Promise<boolean> => (await LocalAuthentication.authenticateAsync({ promptMessage, cancelLabel })).success;

export async function unlock(prompt: string, cancel: string): Promise<void> {
  if (await ask(prompt, cancel)) useLock.setState({ locked: false });
}

/** Both ways need the person who can open the phone. */
export async function setLock(on: boolean, prompt: string, cancel: string): Promise<void> {
  if (!(await ask(prompt, cancel))) return;
  preferences.write('lock', on ? 'on' : 'off');
  useLock.setState({ on });
}
