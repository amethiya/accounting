import { adminUserState } from '@books/shared';
import type { AdminUser, AdminUserAction, AdminUserState } from '@books/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';

import { userTone } from '../../features/platform/tones';
import { adminUsers, changeUser } from '../../shared/api/endpoints';
import { errorText, platformText, useT } from '../../shared/i18n';
import { formatDateTime } from '../../shared/lib/dates';
import { useDebounced } from '../../shared/lib/useDebounced';
import { usePages } from '../../shared/lib/usePages';
import { useWorkspaceKey } from '../../shared/session/useAccess';
import { useReload } from '../../shared/session/useReload';
import { Button, Chip, Choices, Field, ListRow, Notice, Row, Screen, Sheet, Txt } from '../../shared/ui';
import { Pages } from '../../shared/ui/Pages';

const ACTIONS: Record<AdminUserState, readonly AdminUserAction[]> = {
  active: ['sign-out', 'suspend'],
  invited: ['suspend'],
  locked: ['unlock', 'sign-out', 'suspend'],
  suspended: ['restore'],
};

/** One person: where they work, and what helps when they cannot get in. */
function Person({ user, onClose, onDone }: { user: AdminUser; onClose: () => void; onDone: (text: string) => void }) {
  const { t } = useT();
  const key = useWorkspaceKey();
  const queryClient = useQueryClient();
  const [stopping, setStopping] = useState(false);
  const change = useMutation({
    mutationFn: (action: AdminUserAction) => changeUser(user.id, action),
    onSuccess: (_, action) => {
      onDone(platformText(`userDone.${action}`, { name: user.fullName }));
      onClose();
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: [...key] }),
  });
  const stop = platformText('userAction.suspend');
  if (stopping) {
    return (
      <Sheet open title={t('platform.stopUserTitle', { name: user.fullName })} busy={change.isPending} onClose={() => setStopping(false)}>
        <Txt>{t('platform.stopUserBody')}</Txt>
        {change.isError ? <Notice tone="danger">{errorText(change.error)}</Notice> : null}
        <Button kind="danger" label={stop} busy={change.isPending} onPress={() => change.mutate('suspend')} />
        <Button kind="plain" label={t('actions.back')} disabled={change.isPending} onPress={() => setStopping(false)} />
      </Sheet>
    );
  }
  return (
    <Sheet open title={user.fullName} busy={change.isPending} onClose={onClose}>
      <Chip tone={userTone[user.state]} label={platformText(`userState.${user.state}`)} />
      {user.state === 'active' ? null : <Txt as="small">{platformText(`userNote.${user.state}`)}</Txt>}
      <Row label={t('platform.email')} value={user.email} />
      {user.phone ? <Row label={t('platform.phone')} value={user.phone} /> : null}
      <Row label={t('platform.lastSignIn')} value={user.lastLoginAt ? formatDateTime(user.lastLoginAt) : t('platform.never')} />
      {user.places.length > 0 ? <Row label={t('platform.worksAt')} value={user.places.map((p) => p.name ?? t('workspace.platform')).join('\n')} /> : null}
      {change.isError ? <Notice tone="danger">{errorText(change.error)}</Notice> : null}
      {user.canManage
        ? ACTIONS[user.state].map((action) => (
            <Button
              key={action}
              kind={action === 'suspend' ? 'danger' : action === 'sign-out' ? 'secondary' : 'primary'}
              label={platformText(`userAction.${action}`)}
              busy={change.isPending && change.variables === action}
              disabled={change.isPending}
              onPress={() => (action === 'suspend' ? setStopping(true) : change.mutate(action))}
            />
          ))
        : null}
      <Button kind="plain" label={t('actions.close')} disabled={change.isPending} onPress={onClose} />
    </Sheet>
  );
}

export default function Users() {
  const { t } = useT();
  const router = useRouter();
  const key = useWorkspaceKey();
  const reload = useReload('users');
  const state = adminUserState.safeParse(useLocalSearchParams<{ state?: string }>().state).data;
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<AdminUser | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const term = useDebounced(search.trim());
  const pages = usePages([...key, 'users', term, state], (page, signal) => adminUsers({ search: term, page, ...(state ? { state } : {}) }, signal));
  return (
    <Screen inTabs title={t('tabs.users')} {...reload}>
      {done ? <Notice tone="success">{done}</Notice> : null}
      <Field label={t('platform.searchUsers')} value={search} onChangeText={setSearch} autoCorrect={false} autoCapitalize="none" />
      <Choices
        label={t('platform.show')}
        value={state ?? 'all'}
        onChange={(next) => router.setParams({ state: next })}
        options={[{ key: 'all', label: t('platform.all') }, ...adminUserState.options.map((s) => ({ key: s, label: platformText(`userState.${s}`) }))]}
      />
      <Pages pages={pages} empty={t('platform.noMatch')}>
        {(u) => (
          <ListRow
            key={u.id}
            title={u.fullName}
            caption={[u.email, u.places[0]?.name].filter(Boolean).join('\n')}
            chips={
              <>
                <Chip tone={userTone[u.state]} label={platformText(`userState.${u.state}`)} />
                <Chip label={platformText(`userKind.${u.kind}`)} />
              </>
            }
            onPress={() => {
              setDone(null);
              setOpen(u);
            }}
          />
        )}
      </Pages>
      {open ? <Person user={open} onClose={() => setOpen(null)} onDone={setDone} /> : null}
    </Screen>
  );
}
