import { emailToLoginId } from '@books/shared';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { useState } from 'react';

import { PhoneAlerts } from '../../features/alerts/PhoneAlerts';
import { useOutbox } from '../../features/outbox/outbox';
import { errorText, LANGUAGES, setLanguage, useT } from '../../shared/i18n';
import type { Language } from '../../shared/i18n';
import { canLock, setLock, useLock } from '../../shared/phone/lock';
import { signOut } from '../../shared/session/start';
import { preferences } from '../../shared/session/storage';
import { useSession } from '../../shared/session/store';
import { BrandMark, Button, Card, Notice, Screen, Segments, Sheet, Txt } from '../../shared/ui';

/** Asks for the finger, face or phone PIN whenever the app opens. */
function LockCard() {
  const { t } = useT();
  const on = useLock((s) => s.on);
  const [message, setMessage] = useState<string | null>(null);
  async function change() {
    setMessage(null);
    try {
      if (!(await canLock())) return setMessage(t('phone.lockNone'));
      await setLock(!on, t('phone.prompt'), t('actions.cancel'));
    } catch (error) {
      setMessage(errorText(error));
    }
  }
  return (
    <Card>
      <Txt as="heading">{t('phone.lockTitle')}</Txt>
      <Txt as="small" color="textMuted">{t(on ? 'phone.lockOn' : 'phone.lockOff')}</Txt>
      {message ? <Notice tone="warning">{message}</Notice> : null}
      <Button kind="secondary" label={t(on ? 'phone.turnOff' : 'phone.turnOn')} onPress={() => void change()} />
    </Card>
  );
}

function changeLanguage(next: Language): void {
  preferences.write('language', next);
  void setLanguage(next);
}

export default function Account() {
  const { t, language } = useT();
  const router = useRouter();
  const user = useSession((s) => s.user);
  const workspace = useSession((s) => s.workspace);
  const unsent = useOutbox((s) => s.items.length);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <Screen inTabs title={t('tabs.account')}>
      <BrandMark small />
      <Card>
        <Txt as="heading">{user?.fullName ?? ''}</Txt>
        <Txt as="small" color="textMuted">{emailToLoginId(user?.email ?? '')}</Txt>
      </Card>
      <Card>
        <Txt as="small" color="textMuted">{t('account.workspace')}</Txt>
        <Txt as="heading">{workspace?.kind === 'platform' ? t('workspace.platform') : (workspace?.name ?? '')}</Txt>
        <Button kind="secondary" label={t('actions.change')} onPress={() => router.push('/workspace')} />
      </Card>
      <Card>
        <Txt as="heading">{t('account.language')}</Txt>
        <Segments value={language} onChange={changeLanguage} options={LANGUAGES.map((l) => ({ key: l.code, label: l.name }))} />
      </Card>
      <PhoneAlerts />
      <LockCard />
      <Button kind="secondary" label={t('actions.signOut')} onPress={() => setAsking(true)} />
      <Txt as="small" color="textSubtle" style={{ textAlign: 'center' }}>{t('account.version', { version: Constants.expoConfig?.version ?? '' })}</Txt>
      <Sheet open={asking} title={t('account.signOutTitle')} busy={busy} onClose={() => setAsking(false)}>
        {unsent > 0 ? <Notice tone="warning">{t('outbox.signOut', { count: unsent })}</Notice> : null}
        <Txt>{t('account.signOutBody')}</Txt>
        <Button
          kind="danger"
          label={t('actions.signOut')}
          busy={busy}
          onPress={() => {
            setBusy(true);
            void signOut();
          }}
        />
        <Button kind="plain" label={t('actions.cancel')} disabled={busy} onPress={() => setAsking(false)} />
      </Sheet>
    </Screen>
  );
}
