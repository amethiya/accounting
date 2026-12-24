import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { create } from 'zustand';

import { removePhone, savePhone } from '../api/endpoints';
import { currentLanguage } from '../i18n';
import { preferences } from '../session/storage';
import { useSession } from '../session/store';

/**
 * Messages on the phone travel through Expo's push service, which needs the app's Expo project id (and, on Android, the
 * Firebase file set in app.config.js). A build without them works fully; it only keeps its alerts inside the app.
 */
const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;
export const pushIsPossible = Platform.OS !== 'web' && !!projectId;
/** The server names the same channel. */
const CHANNEL = 'alerts';

export const usePush = create<{ on: boolean }>(() => ({ on: pushIsPossible && preferences.read('alerts') === 'on' }));

function remember(on: boolean): void {
  preferences.write('alerts', on ? 'on' : 'off');
  usePush.setState({ on });
}

async function register(): Promise<void> {
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: projectId ?? '' });
  await savePhone({ token, platform: Platform.OS === 'ios' ? 'ios' : 'android', locale: currentLanguage() });
}

export type PushAnswer = 'on' | 'blocked' | 'notReady';

/** `channelName` is what Android shows in the phone's own settings. */
export async function turnPushOn(channelName: string): Promise<PushAnswer> {
  if (!pushIsPossible) return 'notReady';
  // Android asks for permission only once a channel exists.
  if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync(CHANNEL, { name: channelName, importance: Notifications.AndroidImportance.HIGH });
  if (!(await Notifications.requestPermissionsAsync()).granted) return 'blocked';
  await register();
  remember(true);
  return 'on';
}

export async function turnPushOff(): Promise<void> {
  await removePhone();
  remember(false);
}

/** A push address belongs to one sign-in and one language, so it is given again after either changes. */
export function keepPushCurrent(): void {
  if (!usePush.getState().on || useSession.getState().status !== 'signedIn') return;
  // It is tried again the next time the app opens.
  void register().catch(() => undefined);
}

/** The next person on this phone does not see the last one's alerts. */
export const clearShownAlerts = (): void => {
  if (pushIsPossible) void Notifications.dismissAllNotificationsAsync().catch(() => undefined);
};
