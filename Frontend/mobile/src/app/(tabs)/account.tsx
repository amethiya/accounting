import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { useState } from 'react';

import { logout } from '../../shared/api/endpoints';
import { LANGUAGES, setLanguage, useT } from '../../shared/i18n';
import { useSession } from '../../shared/session/store';
import { BrandMark, Button, Card, Screen, Segments, Sheet, Txt } from '../../shared/ui';

/** Signs out here even when the server can't be reached: the saved session is wiped from the phone either way. */
async function signOut(): Promise<void> {
  await logout().catch(() => undefined);
  await useSession.getState().end(null);
}

export default function Account() {
  const { t, language } = useT();
  const router = useRouter();
  const user = useSession((s) => s.user);
  const workspace = useSession((s) => s.workspace);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <Screen inTabs title={t('tabs.account')}>
      <BrandMark small />
      <Card>
        <Txt as="heading">{user?.fullName ?? ''}</Txt>
        <Txt as="small" color="textMuted">{user?.email ?? ''}</Txt>
      </Card>
      <Card>
        <Txt as="small" color="textMuted">{t('account.workspace')}</Txt>
        <Txt as="heading">{workspace?.name ?? ''}</Txt>
        <Button kind="secondary" label={t('actions.change')} onPress={() => router.push('/workspace')} />
      </Card>
      <Card>
        <Txt as="heading">{t('account.language')}</Txt>
        <Segments value={language} onChange={(next) => void setLanguage(next)} options={LANGUAGES.map((l) => ({ key: l.code, label: l.name }))} />
      </Card>
      <Button kind="secondary" label={t('actions.signOut')} onPress={() => setAsking(true)} />
      <Txt as="small" color="textSubtle" style={{ textAlign: 'center' }}>{t('account.version', { version: Constants.expoConfig?.version ?? '' })}</Txt>
      <Sheet open={asking} title={t('account.signOutTitle')} busy={busy} onClose={() => setAsking(false)}>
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
