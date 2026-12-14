import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { errorMessage } from '@/i18n';
import { useStaffContext } from '@/staff/context';
import { CustomerPanel } from '@/staff/CustomerPanel';
import { PhoneLookup } from '@/staff/PhoneLookup';
import { PlaceChooser } from '@/staff/PlaceChooser';
import { Scanner } from '@/staff/Scanner';
import { useScanFlow } from '@/staff/useScanFlow';
import { Button } from '@/theme/components/Button';
import { Notice } from '@/theme/components/Notice';
import { Text } from '@/theme/components/Text';
import { touchTarget } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';

function useAppActive(): boolean {
  const [active, setActive] = useState(AppState.currentState !== 'background');
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => setActive(state === 'active'));
    return () => subscription.remove();
  }, []);
  return active;
}

/**
 * Staff mode: scan the customer's code, one tap to stamp. The scanner stays mounted under the
 * customer panel so "Scan next" is instant; it is released when the tab or the app is not in front.
 */
export default function ScanScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { colors } = theme;
  const staff = useStaffContext();
  const focused = useIsFocused();
  const appActive = useAppActive();
  const inFront = focused && appActive;
  const { business, location } = staff;
  const place = business && location ? { businessId: business.businessId, locationId: location.id } : null;
  const flow = useScanFlow(place?.businessId ?? null, place?.locationId ?? null, inFront);
  const { state } = flow;
  const [choosing, setChoosing] = useState(false);
  const [byPhone, setByPhone] = useState(false);

  if (staff.loading || staff.businesses.length === 0) return <View style={[styles.fill, { backgroundColor: colors.background }]} />;

  const page = { padding: theme.spacing.xl, gap: theme.spacing.lg };
  const scroll = (children: React.ReactNode) => (
    <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={[styles.grow, page]} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );

  const notice =
    state.step === 'scanning' && state.notice ? (
      state.notice === 'unknown_card' ? (
        <Notice title={t('scan.camera.unknownTitle')} body={t('scan.camera.unknownBody')} />
      ) : (
        <Notice title={errorMessage(state.notice)} />
      )
    ) : null;

  let body;
  if (!place || choosing) {
    body = scroll(
      <>
        {notice}
        <PlaceChooser
          businesses={staff.businesses}
          chosen={place}
          onChoose={(businessId, locationId) => {
            staff.choose(businessId, locationId);
            setChoosing(false);
          }}
        />
      </>,
    );
  } else {
    const customer = state.step === 'customer' || state.step === 'submitting' || state.step === 'done' ? state : null;
    const scannerShown = !customer && !byPhone;
    const placeLabel = t('scan.place.label', { business: business?.businessName, address: location?.address });
    // The one place a name is cut short: an 80-character name and a 200-character address would
    // push the camera off a small screen, and both are shown in full where they are chosen.
    const placeText = (
      <View style={styles.shrink}>
        <Text variant="bodyStrong" numberOfLines={2}>
          {business?.businessName}
        </Text>
        <Text variant="caption" color="textMuted" numberOfLines={1}>
          {location?.address}
        </Text>
      </View>
    );
    body = (
      <View style={styles.fill}>
        {/* Scrolls only when it must (a very large system font); normally the camera takes the room left. */}
        <ScrollView
          style={styles.fill}
          contentContainerStyle={[styles.grow, page]}
          scrollEnabled={scannerShown}
          importantForAccessibility={scannerShown ? 'auto' : 'no-hide-descendants'}
          accessibilityElementsHidden={!scannerShown}
        >
          {staff.canChange ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${placeLabel}. ${t('scan.place.change')}`}
              onPress={() => setChoosing(true)}
              style={({ pressed }) => [
                styles.place,
                {
                  gap: theme.spacing.md,
                  paddingVertical: theme.spacing.sm,
                  paddingHorizontal: theme.spacing.md,
                  marginHorizontal: -theme.spacing.md,
                  borderRadius: theme.radius.md,
                  backgroundColor: pressed ? colors.primarySoft : 'transparent',
                },
              ]}
            >
              {placeText}
              <Text variant="label" color="primaryInk">
                {t('scan.place.change')}
              </Text>
            </Pressable>
          ) : (
            <View accessible accessibilityLabel={placeLabel} style={styles.place}>
              {placeText}
            </View>
          )}
          {/* Under the phone form the camera is let go: typing a number takes a while. */}
          <Scanner
            live={inFront && !byPhone}
            reading={state.step === 'scanning' && scannerShown}
            looking={state.step === 'lookingUp'}
            onScanned={flow.onScanned}
          />
          {notice}
          <Button variant="secondary" label={t('scan.phone.open')} disabled={state.step === 'lookingUp'} onPress={() => setByPhone(true)} />
        </ScrollView>
        {customer || byPhone ? (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]}>
            {scroll(
              customer ? (
                <CustomerPanel
                  state={customer}
                  pick={flow.pick}
                  stamp={flow.stamp}
                  redeem={flow.redeem}
                  undo={flow.undo}
                  retry={flow.retry}
                  next={flow.next}
                  touch={flow.touch}
                  canUndo={flow.canUndo}
                  willReturn={flow.willReturn}
                />
              ) : (
                <PhoneLookup
                  onLookup={async (phone) => {
                    const problem = await flow.lookupByPhone(phone);
                    if (!problem) setByPhone(false); // found: after this customer the scanner is back, not the form
                    return problem;
                  }}
                  onBack={() => setByPhone(false)}
                />
              ),
            )}
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.fill, { backgroundColor: colors.background }]}>
      {body}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  grow: { flexGrow: 1 },
  shrink: { flexShrink: 1 },
  place: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: touchTarget },
});
