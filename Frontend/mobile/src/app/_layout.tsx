import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getLocales } from 'expo-localization';
import { Stack, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { AppState, Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { PushTaps } from '../features/alerts/PushTaps';
import { keepOnlyOf, senderMark } from '../features/outbox/outbox';
import { OutboxRunner } from '../features/outbox/OutboxRunner';
import { SendPapers } from '../features/papers/SendPapers';
import { ApiError } from '../shared/api/client';
import { refreshBrand } from '../shared/brand/store';
import { isTestBuild, savedServer, saveServer } from '../shared/config';
import { initI18n, useT } from '../shared/i18n';
import { clearFiles } from '../shared/lib/files';
import { startLock, useLock } from '../shared/phone/lock';
import { clearShownAlerts, pushIsPossible } from '../shared/phone/push';
import { resumeSession } from '../shared/session/start';
import { preferences } from '../shared/session/storage';
import { useSession } from '../shared/session/store';
import { useTheme } from '../shared/theme';
import { Button, Empty, Field, Loading, Screen } from '../shared/ui';
import { LockScreen } from '../shared/ui/LockScreen';

initI18n(preferences.read('language') ?? getLocales()[0]?.languageCode);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 3_000,
      // A lost signal or a server hiccup is worth one more try; a clear "no" is not.
      retry: (count, error) => count < 1 && (!(error instanceof ApiError) || error.status === 0 || error.status >= 500),
    },
    // Always tried, so that a photo without a signal is kept at once and any other work says that it failed.
    mutations: { networkMode: 'always' },
  },
});

// Nothing one person loaded may be left for the next one on the same phone.
useSession.subscribe((state, before) => {
  if (state.epoch !== before.epoch) queryClient.clear();
  if (before.user && !state.user) {
    clearFiles();
    clearShownAlerts();
  }
  // Signed in again, or signed out by choice. A session that only ran out keeps the unsent papers for the same person.
  if (state.epoch !== before.epoch && (state.user || state.signOutReason === null)) keepOnlyOf(state.user?.id ?? null);
});

function Offline() {
  const { t } = useT();
  const [server, setServer] = useState(savedServer);
  const [badServer, setBadServer] = useState(false);
  const [sending, setSending] = useState(false);
  const maySend = useSession((s) => s.workspace?.kind === 'company' && preferences.read('sender') === senderMark(s.user?.id, s.workspace.id));
  function retry() {
    // A computer's address on Wi-Fi changes, so a test build must be able to follow it.
    if (isTestBuild && !saveServer(server)) return setBadServer(true);
    void resumeSession();
  }
  if (sending) return <SendPapers offline onBack={() => setSending(false)} />;
  return (
    <Screen title={t('state.offlineTitle')}>
      <Empty>{t('state.offlineBody')}</Empty>
      {isTestBuild ? (
        <Field label={t('testBuild.server')} hint={t('testBuild.serverHelp')} error={badServer ? t('testBuild.serverRequired') : null} value={server} onChangeText={setServer} autoCapitalize="none" autoCorrect={false} keyboardType="url" />
      ) : null}
      <Button label={t('actions.retry')} onPress={retry} />
      {maySend ? <Button kind="secondary" label={t('outbox.offlineSend')} onPress={() => setSending(true)} /> : null}
    </Screen>
  );
}

/** The app wears the look of the firm that keeps the open books. */
function BrandSync() {
  const signedIn = useSession((s) => s.status === 'signedIn');
  const workspaceId = useSession((s) => s.workspace?.id);
  const epoch = useSession((s) => s.epoch);
  useEffect(() => {
    if (signedIn) void refreshBrand();
  }, [signedIn, workspaceId, epoch]);
  return null;
}

/**
 * Tabs and the screens under this one stay as they were, so coming back to them would show old lists. Moving to another
 * screen loads again what is older than a few seconds.
 */
function FreshOnMove() {
  const path = usePathname();
  const before = useRef(path);
  useEffect(() => {
    if (before.current === path) return;
    before.current = path;
    void queryClient.refetchQueries({ type: 'active', stale: true });
  }, [path]);
  return null;
}

function Navigator() {
  const status = useSession((s) => s.status);
  const hasWorkspace = useSession((s) => s.workspace !== null);
  const { colors } = useTheme();
  if (status === 'starting') {
    return (
      <View style={{ flex: 1, justifyContent: 'center', backgroundColor: colors.background }}>
        <Loading />
      </View>
    );
  }
  if (status === 'offline') return <Offline />;
  const signedIn = status === 'signedIn';
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
      <Stack.Protected guard={signedIn && hasWorkspace}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="approval/[id]" />
        <Stack.Screen name="document/[kind]/[id]" />
        <Stack.Screen name="alerts" />
        <Stack.Screen name="capture" />
        <Stack.Screen name="send" />
        <Stack.Screen name="paper/[id]" />
        <Stack.Screen name="sign-offs" />
        <Stack.Screen name="sign-off/[id]" />
        <Stack.Screen name="report/[key]" />
        <Stack.Screen name="customers" />
        <Stack.Screen name="customer/[id]" />
        <Stack.Screen name="task/[id]" />
        <Stack.Screen name="new-bill" options={{ gestureEnabled: false }} />
        <Stack.Screen name="owed/index" />
        <Stack.Screen name="owed/[id]" />
        <Stack.Screen name="gst-status" />
        <Stack.Screen name="nudge" />
        <Stack.Screen name="notices" />
        <Stack.Screen name="notice/[id]" />
        <Stack.Screen name="new-notice" />
        <Stack.Screen name="firm/[id]" />
        <Stack.Screen name="plan/[id]" />
        <Stack.Screen name="enquiries" />
        <Stack.Screen name="usage" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="workspace" />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="sign-in" />
      </Stack.Protected>
    </Stack>
  );
}

/** The lock lies over the screens, so a half-typed note is still there after unlocking. */
function LockGate({ children }: { children: ReactNode }) {
  const hasSession = useSession((s) => s.user !== null);
  const isLocked = useLock((s) => s.locked);
  const locked = isLocked && hasSession;
  return (
    <>
      <View style={{ flex: 1 }} accessibilityElementsHidden={locked} importantForAccessibility={locked ? 'no-hide-descendants' : 'auto'}>
        {children}
      </View>
      {locked ? <LockScreen /> : null}
    </>
  );
}

startLock();

export default function RootLayout() {
  useEffect(() => {
    void resumeSession();
    if (Platform.OS === 'web') return undefined;
    // Coming back to the app refreshes what is on screen.
    const subscription = AppState.addEventListener('change', (state) => focusManager.setFocused(state === 'active'));
    return () => subscription.remove();
  }, []);
  return (
    <QueryClientProvider client={queryClient}>
      <SafeAreaProvider>
        <StatusBar style="auto" />
        <BrandSync />
        <FreshOnMove />
        <OutboxRunner />
        {pushIsPossible ? <PushTaps /> : null}
        <LockGate>
          <Navigator />
        </LockGate>
      </SafeAreaProvider>
    </QueryClientProvider>
  );
}
