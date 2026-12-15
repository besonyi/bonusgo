import { router } from 'expo-router';
import { BottomTabBar, Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '@/theme/components/Icon';
import { TabIcon } from '@/theme/components/TabIcon';
import { fonts } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';

/** The round QR button: its size, how far it rises above the bar, and the room left for it (and its "Codul meu" label) between tabs. */
const QR_BUTTON = 60;
const QR_RISE = 22;
const QR_GAP = QR_BUTTON + 16;
/** Room for a 24 pt icon and a Manrope label, whose glyphs sit lower in the line than the system face's. */
const BAR_HEIGHT = 60;

/**
 * The full-screen code, one tap from every tab. It is a button, not a tab: it opens the /qr screen
 * over the tabs. It sits in a gap opened between two tabs (`tabBarItemStyle`), centred. The bar is drawn `QR_RISE` lower than the
 * top of this view so the raised part of the button is inside its parent and takes touches on Android.
 */
function TabBarWithQr({ afterIndex, ...props }: BottomTabBarProps & { afterIndex: number }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { colors } = theme;
  // Each tab is (width - QR_GAP) / tabs wide; the gap opens after tab `afterIndex`. Its centre is
  // a share of the width plus a fixed offset, so no measuring is needed.
  const share = (afterIndex + 1) / props.state.routes.length;
  const offset = QR_GAP * (0.5 - share) - QR_GAP / 2;

  return (
    <View style={{ paddingTop: QR_RISE, backgroundColor: colors.background }} pointerEvents="box-none">
      <BottomTabBar {...props} />
      <Pressable
        testID="tab-qr"
        accessibilityRole="button"
        accessibilityLabel={t('tabs.myCode')}
        onPress={() => router.navigate('/qr')}
        style={[styles.qr, { left: `${share * 100}%`, marginLeft: offset }]}
      >
        {({ pressed }) => (
          <>
            <View
              style={[
                styles.qrCircle,
                {
                  backgroundColor: pressed ? colors.primaryPressed : colors.primary,
                  // The ring is the page ground, as in the mock-up: above the bar it melts into the strip
                  // behind the button, and over the white bar it reads as a notch cut around the button.
                  borderColor: colors.background,
                },
                pressed && styles.pressed,
              ]}
            >
              <Icon name="qr" color={colors.onPrimary} size={26} />
            </View>
            {/* The visible name, as on the tabs; the spoken name is the same words, so voice control finds it. */}
            <Text style={[styles.qrLabel, { color: colors.primaryInk }]} maxFontSizeMultiplier={1.2} importantForAccessibility="no">
              {t('tabs.myCode')}
            </Text>
          </>
        )}
      </Pressable>
    </View>
  );
}

/**
 * The customer side: My cards, the code button, Rewards and Profile. Staff mode is not here; staff
 * reach it by choosing "Casier" on the sign-in page.
 */
export default function TabsLayout() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { colors } = theme;
  const insets = useSafeAreaInsets();

  // The gap for the QR button opens between My cards and Rewards: half of it on each side.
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
        // Titles stay one short word, so the bar also fits at 320 dp.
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
      <Tabs.Screen
        name="rewards"
        options={{
          title: t('tabs.rewards'),
          tabBarItemStyle: afterGap,
          tabBarIcon: ({ color, size }) => <TabIcon name="rewards" color={color} size={size} />,
        }}
      />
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

const styles = StyleSheet.create({
  qr: { position: 'absolute', top: 0, width: QR_GAP, alignItems: 'center' },
  qrLabel: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 16, marginTop: 2, textAlign: 'center' },
  qrCircle: {
    width: QR_BUTTON,
    height: QR_BUTTON,
    borderRadius: QR_BUTTON / 2,
    borderWidth: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { transform: [{ scale: 0.97 }] },
});
