import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getLocales } from 'expo-localization';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AppState, Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ApiError } from '../shared/api/client';
import { initI18n, useT } from '../shared/i18n';
import { resumeSession } from '../shared/session/start';
import { useSession } from '../shared/session/store';
import { useTheme } from '../shared/theme';
import { Button, Empty, Loading, Screen } from '../shared/ui';

initI18n(getLocales()[0]?.languageCode);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      // A lost signal or a server hiccup is worth one more try; a clear "no" is not.
      retry: (count, error) => count < 1 && (!(error instanceof ApiError) || error.status === 0 || error.status >= 500),
    },
  },
});

// Nothing one person loaded may be left for the next one on the same phone.
useSession.subscribe((state, before) => {
  if (state.epoch !== before.epoch) queryClient.clear();
});

function Offline() {
  const { t } = useT();
  return (
    <Screen title={t('state.offlineTitle')}>
      <Empty>{t('state.offlineBody')}</Empty>
      <Button label={t('actions.retry')} onPress={() => void resumeSession()} />
    </Screen>
  );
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
        <Navigator />
      </SafeAreaProvider>
    </QueryClientProvider>
  );
}
