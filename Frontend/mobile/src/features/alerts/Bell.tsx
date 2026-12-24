import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Pressable, View } from 'react-native';

import { unreadAlerts } from '../../shared/api/endpoints';
import { useT } from '../../shared/i18n';
import { useAlertsKey } from '../../shared/session/useAccess';
import { TOUCH, useTheme } from '../../shared/theme';
import { BellIcon, Txt } from '../../shared/ui';

export function Bell() {
  const { t } = useT();
  const { colors } = useTheme();
  const router = useRouter();
  const key = useAlertsKey();
  const { data } = useQuery({ queryKey: [...key, 'count'], queryFn: ({ signal }) => unreadAlerts(signal), refetchInterval: 60_000 });
  const unread = data?.unread ?? 0;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={unread > 0 ? t('home.alertsNew', { count: unread }) : t('home.alerts')} onPress={() => router.push('/alerts')} style={{ width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' }}>
      <BellIcon color={colors.text} />
      {unread > 0 ? (
        <View style={{ position: 'absolute', top: 2, right: 0, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center' }}>
          <Txt as="small" color="dangerForeground" style={{ fontSize: 12, lineHeight: 16, fontWeight: '700' }}>{unread > 99 ? '99+' : unread}</Txt>
        </View>
      ) : null}
    </Pressable>
  );
}
