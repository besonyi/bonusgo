import { Tabs } from 'expo-router/js-tabs';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from 'react-native';
import { useSession } from '@/auth/session';
import { staffBusinesses } from '@/staff/context';
import { TabIcon } from '@/theme/components/TabIcon';
import { useTheme } from '@/theme/useTheme';

/**
 * My cards is the first tab, so a signed-in user starts there. Scan exists only for people who
 * stamp for an approved business; when it goes away while the app is open (removed from the staff,
 * business suspended), the user is told why.
 */
export default function TabsLayout() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { colors } = theme;
  const { me } = useSession();
  const isStaff = staffBusinesses(me).length > 0;
  const wasStaff = useRef(isStaff);
  useEffect(() => {
    if (wasStaff.current && !isStaff && me) {
      Alert.alert(t('scan.accessLost.title'), t('scan.accessLost.body'), [{ text: t('common.ok') }]);
    }
    wasStaff.current = isStaff;
  }, [isStaff, me, t]);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.background },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.hairline },
        // Three tabs at 320 dp leave about 100 dp each: titles are one short word, with room for descenders.
        tabBarLabelStyle: { fontSize: 12, lineHeight: 16, fontWeight: '600' },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t('tabs.cards'),
          tabBarIcon: ({ color, size }) => <TabIcon name="cards" color={color} size={size} />,
        }}
      />
      <Tabs.Protected guard={isStaff}>
        <Tabs.Screen
          name="scan"
          options={{
            title: t('tabs.scan'),
            tabBarIcon: ({ color, size }) => <TabIcon name="scan" color={color} size={size} />,
          }}
        />
      </Tabs.Protected>
      <Tabs.Screen
        name="profile"
        options={{
          title: t('tabs.profile'),
          tabBarIcon: ({ color, size }) => <TabIcon name="profile" color={color} size={size} />,
        }}
      />
    </Tabs>
  );
}
