import { router } from 'expo-router';
import { BottomTabBar, Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSession } from '@/auth/session';
import { staffBusinesses } from '@/staff/context';
import { Icon } from '@/theme/components/Icon';
import { TabIcon } from '@/theme/components/TabIcon';
import { fonts } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';

/** The round QR button: its size, how far it rises above the bar, and the room left for it between tabs. */
const QR_BUTTON = 60;
const QR_RISE = 22;
const QR_GAP = QR_BUTTON + 16;
/** Room for a 24 pt icon and a Manrope label, whose glyphs sit lower in the line than the system face's. */
const BAR_HEIGHT = 60;

/**
 * The full-screen code, one tap from every tab. It is a button, not a tab: it opens the /qr screen
 * over the tabs. It sits in a gap opened between two tabs (`tabBarItemStyle`), centred when there
 * are two tabs and beside My cards when there are three. The bar is drawn `QR_RISE` lower than the
 * top of this view so the raised part of the button is inside its parent and takes touches on Android.
 */
function TabBarWithQr({ afterIndex, ...props }: BottomTabBarProps & { afterIndex: number }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { colors } = theme;
  // Each tab is (width - QR_GAP) / tabs wide; the gap opens after tab `afterIndex`. Its centre is
  // a share of the width plus a fixed offset, so no measuring is needed.
  const share = (afterIndex + 1) / props.state.routes.length;
  const offset = QR_GAP * (0.5 - share) - QR_BUTTON / 2;

  return (
    <View style={{ paddingTop: QR_RISE, backgroundColor: colors.background }} pointerEvents="box-none">
      <BottomTabBar {...props} />
      <Pressable
        testID="tab-qr"
        accessibilityRole="button"
        accessibilityLabel={t('cards.qrLabel')}
        onPress={() => router.navigate('/qr')}
        style={({ pressed }) => [
          styles.qr,
          {
            left: `${share * 100}%`,
            marginLeft: offset,
            backgroundColor: pressed ? colors.primaryPressed : colors.primary,
            // The ring is the page ground, as in the mock-up: above the bar it melts into the strip
            // behind the button, and over the white bar it reads as a notch cut around the button.
            borderColor: colors.background,
          },
          pressed && styles.pressed,
        ]}
      >
        <Icon name="qr" color={colors.onPrimary} size={26} />
      </Pressable>
    </View>
  );
}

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
  const insets = useSafeAreaInsets();
  const isStaff = staffBusinesses(me).length > 0;
  const wasStaff = useRef(isStaff);
  useEffect(() => {
    if (wasStaff.current && !isStaff && me) {
      Alert.alert(t('scan.accessLost.title'), t('scan.accessLost.body'), [{ text: t('common.ok') }]);
    }
    wasStaff.current = isStaff;
  }, [isStaff, me, t]);

  // The gap for the QR button opens after My cards: half of it on each side.
  const beforeGap = { marginRight: QR_GAP / 2 };
  const afterGap = { marginLeft: QR_GAP / 2 };

  return (
    <Tabs
      tabBar={(props) => <TabBarWithQr {...props} afterIndex={0} />}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.background },
        tabBarActiveTintColor: colors.primaryInk,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.hairline,
          height: BAR_HEIGHT + insets.bottom,
          paddingTop: 6,
        },
        // Three tabs and the button at 320 dp leave about 80 dp a tab: titles are one short word.
        tabBarLabelStyle: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 16 },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t('tabs.cards'),
          tabBarItemStyle: beforeGap,
          tabBarIcon: ({ color, size }) => <TabIcon name="cards" color={color} size={size} />,
        }}
      />
      <Tabs.Protected guard={isStaff}>
        <Tabs.Screen
          name="scan"
          options={{
            title: t('tabs.scan'),
            tabBarItemStyle: afterGap,
            tabBarIcon: ({ color, size }) => <TabIcon name="scan" color={color} size={size} />,
          }}
        />
      </Tabs.Protected>
      <Tabs.Screen
        name="profile"
        options={{
          title: t('tabs.profile'),
          tabBarItemStyle: isStaff ? undefined : afterGap,
          tabBarIcon: ({ color, size }) => <TabIcon name="profile" color={color} size={size} />,
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  qr: {
    position: 'absolute',
    top: 0,
    width: QR_BUTTON,
    height: QR_BUTTON,
    borderRadius: QR_BUTTON / 2,
    borderWidth: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { transform: [{ scale: 0.97 }] },
});
