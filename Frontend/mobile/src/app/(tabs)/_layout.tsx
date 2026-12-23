import { Tabs } from 'expo-router';

import { useT } from '../../shared/i18n';
import { useAccess } from '../../shared/session/useAccess';
import { useTheme } from '../../shared/theme';
import { AccountIcon, ApprovalsIcon, BillsIcon, CameraIcon, HomeIcon } from '../../shared/ui';

const hidden = { href: null } as const;

export default function TabsLayout() {
  const { t } = useT();
  const { colors } = useTheme();
  const { can } = useAccess();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t('tabs.home'), tabBarIcon: ({ color }) => <HomeIcon color={String(color)} /> }} />
      <Tabs.Screen name="approvals" options={{ title: t('tabs.approvals'), tabBarIcon: ({ color }) => <ApprovalsIcon color={String(color)} /> }} />
      <Tabs.Screen name="bills" options={{ title: t('tabs.bills'), tabBarIcon: ({ color }) => <BillsIcon color={String(color)} />, ...(can('purchase.view') || can('sales.view') ? {} : hidden) }} />
      <Tabs.Screen name="capture" options={{ title: t('tabs.capture'), tabBarIcon: ({ color }) => <CameraIcon color={String(color)} />, ...(can('expenses.create') && can('expenses.view') ? {} : hidden) }} />
      <Tabs.Screen name="account" options={{ title: t('tabs.account'), tabBarIcon: ({ color }) => <AccountIcon color={String(color)} /> }} />
    </Tabs>
  );
}
