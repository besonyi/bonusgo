import { Tabs } from 'expo-router/js-tabs';
import { useTranslation } from 'react-i18next';
import { TabIcon } from '@/theme/components/TabIcon';
import { useTheme } from '@/theme/useTheme';

/** My cards is the first tab, so a signed-in user starts there. */
export default function TabsLayout() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { colors } = theme;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.background },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.hairline },
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t('tabs.cards'),
          tabBarIcon: ({ color, size }) => <TabIcon name="cards" color={color} size={size} />,
        }}
      />
      {/* The Scan tab (Task 13) goes here, between the two, inside <Tabs.Protected guard={isStaff}>. */}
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
