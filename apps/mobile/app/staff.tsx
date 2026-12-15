import { useIsFocused } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, AppState, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSession } from '@/auth/session';
import { errorMessage } from '@/i18n';
import { useStaffContext } from '@/staff/context';
import { CustomerPanel } from '@/staff/CustomerPanel';
import { CustomerLookup } from '@/staff/PhoneLookup';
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
 * The phone number has no staff role at an approved business: never had one (signed in as "Casier"
 * by mistake, or not added yet), or lost it while the app was open. Say which, and offer the way out.
 */
function NoAccess({ lost }: { lost: boolean }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { me, setMode, signOut } = useSession();
  return (
    <View style={[styles.grow, { padding: theme.spacing.xl, gap: theme.spacing.lg, justifyContent: 'center' }]}>
      <Text variant="title" accessibilityRole="header">
        {lost ? t('scan.accessLost.title') : t('staff.notAdded.title', { phone: me?.user.phone ?? '' })}
      </Text>
      <Text color="textMuted">{lost ? t('scan.accessLost.body') : t('staff.notAdded.body')}</Text>
      <Button label={t('staff.notAdded.asCustomer')} onPress={() => void setMode('customer')} />
      <Button variant="quiet" label={t('staff.notAdded.changeNumber')} onPress={() => void signOut()} />
    </View>
  );
}

/** "Mod casier" and the way out. Ieși signs out to the sign-in page, so it asks first. */
function StaffHeader() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { colors } = theme;
  const { signOut } = useSession();
  const ask = () =>
    Alert.alert(t('profile.logoutConfirmTitle'), t('profile.logoutConfirmBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('profile.logoutConfirm'), style: 'destructive', onPress: () => void signOut() },
    ]);
  return (
    <View style={[styles.header, { paddingHorizontal: theme.spacing.xl, paddingTop: theme.spacing.sm, gap: theme.spacing.md }]}>
      <Text variant="label" color="textMuted" accessibilityRole="header">
        {t('staff.mode')}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('staff.signOut')}
        onPress={ask}
        style={({ pressed }) => [
          styles.signOut,
          { paddingHorizontal: theme.spacing.md, borderRadius: theme.radius.md, borderColor: colors.border, backgroundColor: pressed ? colors.hairline : 'transparent' },
        ]}
      >
        <Text variant="label">{t('staff.signOut')}</Text>
      </Pressable>
    </View>
  );
}

/**
 * Staff mode: scan the customer's code (or type the member code); a stamp is one tap, a bill is the amount and one tap. The scanner stays mounted under the
 * customer panel so "Scan next" is instant; it is released when the screen or the app is not in front.
 * Staff reach it by choosing "Casier" on the sign-in page; it is the whole app for them.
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
  const [byCode, setByCode] = useState(false);
  const hadAccess = useRef(false);
  if (staff.businesses.length > 0) hadAccess.current = true;

  const frame = (children: React.ReactNode) => (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.fill, { backgroundColor: colors.background }]}>
      <StaffHeader />
      {children}
    </SafeAreaView>
  );

  if (staff.loading) return frame(null);
  if (staff.businesses.length === 0) return frame(<NoAccess lost={hadAccess.current} />);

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
    const scannerShown = !customer && !byCode;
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
          {/* Under the code form the camera is let go: typing a code takes a while. */}
          <Scanner
            live={inFront && !byCode}
            reading={state.step === 'scanning' && scannerShown}
            looking={state.step === 'lookingUp'}
            onScanned={flow.onScanned}
          />
          {notice}
          <Button variant="secondary" label={t('scan.code.open')} disabled={state.step === 'lookingUp'} onPress={() => setByCode(true)} />
        </ScrollView>
        {customer || byCode ? (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]}>
            {customer ? (
              <CustomerPanel
                state={customer}
                pick={flow.pick}
                keypad={flow.keypad}
                billKey={flow.billKey}
                billClear={flow.billClear}
                togglePoints={flow.togglePoints}
                visit={flow.visit}
                maxBillMinor={flow.maxBillMinor}
                stampPer={flow.stampPer}
                redeem={flow.redeem}
                undo={flow.undo}
                retry={flow.retry}
                next={flow.next}
                touch={flow.touch}
                canUndo={flow.canUndo}
                willReturn={flow.willReturn}
              />
            ) : (
              scroll(
                <CustomerLookup
                  onLookup={async (body) => {
                    const problem = await flow.lookupBy(body);
                    if (!problem) setByCode(false); // found: after this customer the scanner is back, not the form
                    return problem;
                  }}
                  onBack={() => setByCode(false)}
                />,
              )
            )}
          </View>
        ) : null}
      </View>
    );
  }

  return frame(body);
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  grow: { flexGrow: 1 },
  shrink: { flexShrink: 1 },
  place: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: touchTarget },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  signOut: { minHeight: touchTarget, minWidth: touchTarget, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
