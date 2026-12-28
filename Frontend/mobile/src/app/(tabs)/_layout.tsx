import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useT } from '../../shared/i18n';
import type { AppKey } from '../../shared/i18n';
import { useSession } from '../../shared/session/store';
import { shownTabs } from '../../shared/session/tabs';
import type { Tab } from '../../shared/session/tabs';
import { useAccess } from '../../shared/session/useAccess';
import { useTheme } from '../../shared/theme';
import { AccountIcon, ApprovalsIcon, BillsIcon, FirmIcon, HomeIcon, PapersIcon, PeopleIcon, ReportsIcon, RupeeIcon, TasksIcon } from '../../shared/ui';
import type { IconProps } from '../../shared/ui';

const TABS: readonly { name: Tab; title: AppKey; icon: (p: IconProps) => React.JSX.Element }[] = [
  { name: 'index', title: 'tabs.home', icon: HomeIcon },
  { name: 'papers', title: 'tabs.papers', icon: PapersIcon },
  { name: 'approvals', title: 'tabs.approvals', icon: ApprovalsIcon },
  { name: 'bills', title: 'tabs.bills', icon: BillsIcon },
  { name: 'reports', title: 'tabs.reports', icon: ReportsIcon },
  { name: 'tasks', title: 'tabs.tasks', icon: TasksIcon },
  { name: 'firms', title: 'tabs.firms', icon: FirmIcon },
  { name: 'users', title: 'tabs.users', icon: PeopleIcon },
  { name: 'plans', title: 'tabs.plans', icon: RupeeIcon },
  { name: 'account', title: 'tabs.account', icon: AccountIcon },
];

export default function TabsLayout() {
  const { t } = useT();
  const { colors } = useTheme();
  const { can } = useAccess();
  const insets = useSafeAreaInsets();
  const shown = shownTabs(useSession((s) => s.workspace?.kind), can);
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        // Room for the words under the pictures, with the phone's own bar below them.
        tabBarStyle: { height: 58 + insets.bottom, backgroundColor: colors.surface, borderTopColor: colors.border },
        tabBarLabelStyle: { fontSize: 12, lineHeight: 16, fontWeight: '600' },
      }}
    >
      {TABS.map(({ name, title, icon: Icon }) => (
        <Tabs.Screen key={name} name={name} options={{ title: t(title), tabBarIcon: ({ color }) => <Icon color={String(color)} />, ...(shown.has(name) ? {} : { href: null }) }} />
      ))}
    </Tabs>
  );
}
