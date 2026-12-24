import { useCallback, useEffect, useState } from 'react';
import { AppState, BackHandler, View } from 'react-native';

import { BrandMark } from './BrandMark';
import { Button, Notice, Txt } from './index';
import { useT } from '../i18n';
import { canLock, unlock } from '../phone/lock';
import { signOut } from '../session/start';
import { space, useTheme } from '../theme';

/** Covers everything until the person proves the phone is theirs. The screens stay as they were behind it. */
export function LockScreen() {
  const { t } = useT();
  const { colors } = useTheme();
  const [noWay, setNoWay] = useState(false);
  const [busy, setBusy] = useState(false);
  const ask = useCallback(async () => {
    try {
      setNoWay(!(await canLock()));
      await unlock(t('phone.prompt'), t('actions.cancel'));
    } catch {
      // The button asks again.
    }
  }, [t]);
  useEffect(() => {
    if (AppState.currentState === 'active') void ask();
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      BackHandler.exitApp();
      return true;
    });
    return () => back.remove();
    // Once per lock; afterwards the person presses the button.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <View accessibilityViewIsModal style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: colors.background, justifyContent: 'center', padding: space.xl, gap: space.lg }}>
      <View style={{ alignSelf: 'center' }}>
        <BrandMark />
      </View>
      <Txt as="heading" style={{ textAlign: 'center' }}>{t('phone.locked')}</Txt>
      {noWay ? <Notice tone="warning">{t('phone.lockNone')}</Notice> : null}
      <Button label={t('phone.unlock')} onPress={() => void ask()} />
      <Button
        kind="plain"
        label={t('actions.signOut')}
        busy={busy}
        onPress={() => {
          setBusy(true);
          void signOut();
        }}
      />
    </View>
  );
}
