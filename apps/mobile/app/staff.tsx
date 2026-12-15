import { useIsFocused } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, AppState, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSession } from '@/auth/session';
import { BusinessBadge } from '@/cards/BusinessBadge';
import { errorMessage } from '@/i18n';
import { useStaffContext } from '@/staff/context';
import { CustomerPanel } from '@/staff/CustomerPanel';
import { CustomerLookup } from '@/staff/PhoneLookup';
import { PlaceChooser } from '@/staff/PlaceChooser';
import { Scanner } from '@/staff/Scanner';
import { useScanFlow } from '@/staff/useScanFlow';
import { Button } from '@/theme/components/Button';
import { Icon } from '@/theme/components/Icon';
import { Notice } from '@/theme/components/Notice';
import { StatePage } from '@/theme/components/StatePage';
import { Text } from '@/theme/components/Text';
import { touchTarget } from '@/theme/tokens';
import { SchemeOverride, useTheme } from '@/theme/useTheme';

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
    <View style={[styles.grow, { padding: theme.spacing.xl }]}>
      <StatePage
        icon="users"
        title={lost ? t('scan.accessLost.title') : t('staff.notAdded.title', { phone: me?.user.phone ?? '' })}
        body={lost ? t('scan.accessLost.body') : t('staff.notAdded.body')}
        actions={
          <>
            <Button icon="card" label={t('staff.notAdded.asCustomer')} onPress={() => void setMode('customer')} />
            <Button variant="secondary" label={t('staff.notAdded.changeNumber')} onPress={() => void signOut()} />
          </>
        }
      />
    </View>
  );
}

type Place = { businessName: string; address: string; inkColor: string | null; onChange: (() => void) | null };

/**
 * The dark header of staff mode, in both schemes: the shop's badge, "Mod casier", the shop and the
 * address (tap to change, when there is more than one place), and Ieși. Long names wrap in full.
 * Ieși signs out to the sign-in page, so it asks first.
 */
function StaffHeaderBar({ place }: { place: Place | null }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { colors } = theme;
  const insets = useSafeAreaInsets();
  const { signOut } = useSession();
  const ask = () =>
    Alert.alert(t('profile.logoutConfirmTitle'), t('profile.logoutConfirmBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('profile.logoutConfirm'), style: 'destructive', onPress: () => void signOut() },
    ]);
  const placeLabel = place ? t('scan.place.label', { business: place.businessName, address: place.address }) : '';
  const placeText = place ? (
    <>
      <Text variant="bodyStrong">{place.businessName}</Text>
      <Text variant="caption" color="textMuted">
        {place.address}
      </Text>
      {place.onChange ? (
        <Text variant="label" color="primaryInk">
          {t('scan.place.change')}
        </Text>
      ) : null}
    </>
  ) : null;
  return (
    <View
      testID="staff-header"
      style={[
        styles.header,
        {
          gap: theme.spacing.md,
          paddingTop: insets.top + theme.spacing.md,
          paddingBottom: theme.spacing.md,
          paddingHorizontal: theme.spacing.lg,
          backgroundColor: colors.surface,
        },
      ]}
    >
      {place ? <BusinessBadge name={place.businessName} inkColor={place.inkColor ?? ''} /> : null}
      <View style={styles.who}>
        {/* "Mod casier" shares its row with Ieși; the shop and address get the full width below, so a long name wraps by words. */}
        <View style={[styles.topRow, { gap: theme.spacing.md }]}>
          <Text variant="caption" color="textMuted" accessibilityRole="header" style={styles.shrink}>
            {t('staff.mode')}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('staff.signOut')}
            onPress={ask}
            style={({ pressed }) => [
              styles.signOut,
              { gap: theme.spacing.sm, paddingHorizontal: theme.spacing.md, borderRadius: theme.radius.md, borderColor: colors.border, backgroundColor: pressed ? colors.hairline : 'transparent' },
            ]}
          >
            <Icon name="logout" color={colors.text} size={18} />
            <Text variant="label">{t('staff.signOut')}</Text>
          </Pressable>
        </View>
        {place?.onChange ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${placeLabel}. ${t('scan.place.change')}`}
            onPress={place.onChange}
            style={({ pressed }) => [
              styles.placeButton,
              { borderRadius: theme.radius.sm, marginHorizontal: -theme.spacing.xs, paddingHorizontal: theme.spacing.xs, backgroundColor: pressed ? colors.primarySoft : 'transparent' },
            ]}
          >
            {placeText}
          </Pressable>
        ) : place ? (
          <View accessible accessibilityLabel={placeLabel}>
            {placeText}
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** The header is drawn in the dark scheme in both schemes, like the camera under it. */
function StaffHeader({ place }: { place: Place | null }) {
  return (
    <SchemeOverride value="dark">
      <StaffHeaderBar place={place} />
    </SchemeOverride>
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

  const frame = (children: React.ReactNode, shown: Place | null = null) => (
    <SafeAreaView edges={['left', 'right']} style={[styles.fill, { backgroundColor: colors.background }]}>
      <StatusBar style="light" />
      <StaffHeader place={shown} />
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
        // A lookup records nothing; the title says so and the body says why.
        <Notice title={t('scan.problem.nothingTitle')} body={errorMessage(state.notice)} />
      )
    ) : null;

  let body;
  let shown: Place | null = null;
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
    shown =
      business && location
        ? { businessName: business.businessName, address: location.address, inkColor: flow.inkColor, onChange: staff.canChange ? () => setChoosing(true) : null }
        : null;
    body = (
      <View style={styles.fill}>
        {/* Scrolls only when it must (a very large system font); normally the camera takes the room left. */}
        <ScrollView
          style={styles.fill}
          contentContainerStyle={styles.grow}
          scrollEnabled={scannerShown}
          importantForAccessibility={scannerShown ? 'auto' : 'no-hide-descendants'}
          accessibilityElementsHidden={!scannerShown}
        >
          {/* Under the code form the camera is let go: typing a code takes a while. */}
          <Scanner
            live={inFront && !byCode}
            reading={state.step === 'scanning' && scannerShown}
            looking={state.step === 'lookingUp'}
            onScanned={flow.onScanned}
            notice={notice}
            onEnterCode={() => setByCode(true)}
            enterCodeDisabled={state.step === 'lookingUp'}
          />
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

  return frame(body, shown);
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  grow: { flexGrow: 1 },
  shrink: { flexShrink: 1 },
  header: { flexDirection: 'row', alignItems: 'flex-start' },
  who: { flex: 1 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  placeButton: { minHeight: touchTarget, justifyContent: 'center' },
  signOut: { flexDirection: 'row', minHeight: touchTarget, minWidth: touchTarget, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
