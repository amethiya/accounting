import { passwordPolicy } from '@books/shared';
import { useState } from 'react';

import { ApiError } from '../shared/api/client';
import { login } from '../shared/api/endpoints';
import { isTestBuild, savedServer, saveServer } from '../shared/config';
import { errorText, useT } from '../shared/i18n';
import { enter } from '../shared/session/start';
import { useSession } from '../shared/session/store';
import { BrandMark, Button, Card, Field, Notice, Screen, Txt } from '../shared/ui';

export default function SignIn() {
  const { t } = useT();
  const reason = useSession((s) => s.signOutReason);
  const [server, setServer] = useState(savedServer);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [needsCode, setNeedsCode] = useState(false);
  /** An accountant gave this customer a starting password; nothing opens until they choose their own. */
  const [needsNew, setNeedsNew] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [repeated, setRepeated] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** The code and the new password were asked of the person typed before. */
  function changeEmail(next: string) {
    setEmail(next);
    setNeedsCode(false);
    setCode('');
    setNeedsNew(false);
    setNewPassword('');
    setRepeated('');
  }

  async function submit() {
    if (busy) return;
    if (isTestBuild && !saveServer(server)) return setError(t('testBuild.serverRequired'));
    if (!email.trim() || !password) return setError(t('signIn.required'));
    if (needsCode && !code.trim()) return setError(t('signIn.codeRequired'));
    if (needsNew && !passwordPolicy.safeParse(newPassword).success) return setError(t('signIn.newPasswordHelp'));
    if (needsNew && newPassword !== repeated) return setError(t('signIn.different'));
    setBusy(true);
    setError(null);
    try {
      const result = await login({ email: email.trim(), password, ...(needsCode ? { mfaCode: code.trim() } : {}), ...(needsNew ? { newPassword } : {}) });
      if ('mfaRequired' in result) setNeedsCode(true);
      else await enter(result);
    } catch (e) {
      if (e instanceof ApiError && e.reason === 'AUTH_PASSWORD_CHANGE_REQUIRED') setNeedsNew(true);
      else if (e instanceof ApiError && e.reason === 'AUTH_MFA_REQUIRED') setNeedsCode(true);
      else setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title={<BrandMark />}>
      {reason ? <Notice tone="info">{t(`signIn.ended.${reason}`)}</Notice> : null}
      <Card style={{ gap: 16 }}>
        <Txt as="heading">{t('signIn.title')}</Txt>
        {isTestBuild ? (
          <Field label={t('testBuild.server')} hint={t('testBuild.serverHelp')} value={server} onChangeText={setServer} autoCapitalize="none" autoCorrect={false} keyboardType="url" />
        ) : null}
        <Field label={t('signIn.email')} value={email} onChangeText={changeEmail} autoCapitalize="none" autoCorrect={false} autoComplete="email" keyboardType="email-address" textContentType="username" />
        <Field label={t('signIn.password')} value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete="current-password" textContentType="password" onSubmitEditing={() => void submit()} />
        {needsCode ? (
          <Field label={t('signIn.code')} hint={t('signIn.codeHelp')} value={code} onChangeText={setCode} autoFocus autoCapitalize="none" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={20} onSubmitEditing={() => void submit()} />
        ) : null}
        {needsNew ? (
          <>
            <Notice tone="info">{t('signIn.newPasswordHelp')}</Notice>
            <Field label={t('signIn.newPassword')} value={newPassword} onChangeText={setNewPassword} secureTextEntry autoCapitalize="none" autoComplete="new-password" textContentType="newPassword" />
            <Field label={t('signIn.repeat')} value={repeated} onChangeText={setRepeated} secureTextEntry autoCapitalize="none" autoComplete="new-password" textContentType="newPassword" onSubmitEditing={() => void submit()} />
          </>
        ) : null}
        {error ? <Notice tone="danger">{error}</Notice> : null}
        <Button label={t('actions.signIn')} busy={busy} onPress={() => void submit()} />
      </Card>
      <Txt as="small" color="textMuted">{t('signIn.twoDevices')}</Txt>
    </Screen>
  );
}
