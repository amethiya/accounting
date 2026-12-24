import { useQueryClient } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { useEffect } from 'react';

import { openAlert } from './openAlert';
import { readAlert } from '../../shared/api/endpoints';
import { useT } from '../../shared/i18n';
import { keepPushCurrent } from '../../shared/phone/push';
import { useSession } from '../../shared/session/store';

Notifications.setNotificationHandler({
  handleNotification: () => Promise.resolve({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

/** Opens what a tapped message is about. Rendered only in a build that can receive messages. */
export function PushTaps() {
  const router = useRouter();
  const { language } = useT();
  const queryClient = useQueryClient();
  const signedIn = useSession((s) => s.status === 'signedIn');
  const epoch = useSession((s) => s.epoch);
  const tapped = Notifications.useLastNotificationResponse();

  useEffect(() => {
    if (signedIn) keepPushCurrent();
  }, [signedIn, epoch, language]);

  useEffect(() => {
    const arrived = Notifications.addNotificationReceivedListener(() => void queryClient.invalidateQueries());
    return () => arrived.remove();
  }, [queryClient]);

  useEffect(() => {
    if (!signedIn || !tapped) return;
    Notifications.clearLastNotificationResponse();
    const id = tapped.notification.request.content.data?.alertId;
    const showList = () => router.navigate('/alerts');
    // Several alerts in one message, or one this app has no screen for: the list explains it.
    if (typeof id !== 'string') return showList();
    readAlert(id)
      .then((alert) => openAlert(alert.link))
      .then((opened) => (opened ? undefined : showList()))
      .catch(showList);
  }, [signedIn, tapped, router]);
  return null;
}
