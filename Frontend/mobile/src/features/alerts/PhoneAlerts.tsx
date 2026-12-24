import { useMutation } from '@tanstack/react-query';
import { Linking } from 'react-native';

import { errorText, useT } from '../../shared/i18n';
import { pushIsPossible, turnPushOff, turnPushOn, usePush } from '../../shared/phone/push';
import { Button, Card, Notice, Txt } from '../../shared/ui';

/** Turns messages on this phone on or off. `onlyOffer` is Home's version: it shows until they are on. */
export function PhoneAlerts({ onlyOffer = false }: { onlyOffer?: boolean }) {
  const { t } = useT();
  const on = usePush((s) => s.on);
  const change = useMutation({ mutationFn: async (turnOn: boolean) => (turnOn ? turnPushOn(t('alerts.title')) : turnPushOff().then(() => null)) });
  if (onlyOffer && (on || !pushIsPossible)) return null;
  const blocked = change.data === 'blocked';
  return (
    <Card>
      <Txt as="heading">{t('phone.alertsTitle')}</Txt>
      <Txt as="small" color="textMuted">{t(!pushIsPossible ? 'phone.notReady' : on ? 'phone.alertsOn' : 'phone.alertsOff')}</Txt>
      {blocked ? <Notice tone="warning">{t('phone.blocked')}</Notice> : null}
      {change.error ? <Notice tone="danger">{change.variables ? t('phone.failed') : errorText(change.error)}</Notice> : null}
      {blocked ? <Button kind="secondary" label={t('phone.openSettings')} onPress={() => void Linking.openSettings()} /> : null}
      {pushIsPossible ? <Button kind="secondary" label={t(on ? 'phone.turnOff' : 'phone.turnOn')} busy={change.isPending} onPress={() => change.mutate(!on)} /> : null}
    </Card>
  );
}
