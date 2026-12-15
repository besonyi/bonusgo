import { StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { inkTones, palettes } from '../tokens';
import { Icon } from './Icon';
import { Text } from './Text';

export type ArtVariant = 'customer' | 'staff';
/** login: the sign-in header. code and name: the smaller header of the next two steps. */
export type ArtScene = 'login' | 'code' | 'name';

/**
 * The art is an illustration, the same in both schemes (like the full-screen QR), so it takes its
 * colours from the fixed light and dark palettes rather than the current scheme. Nothing in it is
 * text: what it shows is said by the title under it.
 */
const L = palettes.light;
const D = palettes.dark;
const SHOPS = inkTones.light;

/** The ground the art is drawn on: the green for customers, the near-black counter for staff. */
export function artGround(variant: ArtVariant): string {
  return variant === 'staff' ? D.surface : L.primary;
}

/** Soft rings in the top right, the "signal" of the canvas look. */
function Rings({ cx, cy, ink }: { cx: number; cy: number; ink: string }) {
  return (
    <G>
      {[34, 60, 86, 112, 138, 164].map((r) => (
        <Circle key={r} cx={cx} cy={cy} r={r} stroke={ink} strokeOpacity={0.14} strokeWidth={1.2} fill="none" />
      ))}
    </G>
  );
}

/** A four-pointed sparkle. */
function Spark({ x, y, s = 5 }: { x: number; y: number; s?: number }) {
  return <Path d={`M${x} ${y - s}L${x + s * 0.3} ${y - s * 0.3}L${x + s} ${y}L${x + s * 0.3} ${y + s * 0.3}L${x} ${y + s}L${x - s * 0.3} ${y + s * 0.3}L${x - s} ${y}L${x - s * 0.3} ${y - s * 0.3}Z`} fill={L.surface} fillOpacity={0.85} />;
}

/** A shop front: an awning with scallops in the shop's colour, a cream front, a door and a sign. */
function Shop({ x, y, w, h, ink }: { x: number; y: number; w: number; h: number; ink: string }) {
  const scallops = 4;
  const sw = w / scallops;
  const scallopPath = Array.from({ length: scallops }, (_, i) => `M${x + i * sw} ${y + 22} a${sw / 2} 9 0 0 0 ${sw} 0`).join(' ');
  return (
    <G>
      <Rect x={x + 4} y={y + 18} width={w - 8} height={h} rx={4} fill={L.background} />
      <Rect x={x} y={y} width={w} height={23} rx={6} fill={ink} />
      <Path d={scallopPath} fill={ink} />
      {Array.from({ length: scallops }, (_, i) => (
        <Rect key={i} x={x + i * sw + sw / 2 - 3} y={y + 2} width={6} height={20} fill={L.surface} fillOpacity={0.9} />
      ))}
      <Circle cx={x + w / 2} cy={y + 52} r={11} fill={ink} />
      <Rect x={x + w / 2 - 13} y={y + h - 26} width={26} height={44} rx={3} fill={ink} fillOpacity={0.85} />
    </G>
  );
}

function CustomerLogin() {
  const brown = SHOPS['#7A4A2B'];
  return (
    <>
      <Circle cx={322} cy={128} r={13} fill={L.onPrimary} fillOpacity={0.55} />
      <Spark x={14} y={214} />
      <Spark x={378} y={196} />
      <Path d="M-400 262 L0 262 Q 195 238 390 262 L790 262 V 340 H -400 Z" fill={L.primaryPressed} />
      <Shop x={22} y={134} w={84} h={96} ink={brown} />
      <Shop x={152} y={118} w={92} h={110} ink={SHOPS['#2F4BA8']} />
      <Shop x={292} y={140} w={80} h={92} ink={SHOPS['#0E7490']} />
      {/* The stamp card: five stamps, three to go, the gift as the last slot. */}
      <G transform="rotate(-5 130 250)">
        <Rect x={24} y={196} width={214} height={106} rx={18} fill={L.background} />
        {[0, 1, 2, 3, 4].map((i) => (
          <Circle key={`s${i}`} cx={50 + i * 37} cy={224} r={12.5} fill={brown} />
        ))}
        <Circle cx={50} cy={258} r={12.5} fill={brown} />
        {[1, 2, 3].map((i) => (
          <Circle key={`e${i}`} cx={50 + i * 37} cy={258} r={11.5} fill="none" stroke={L.border} strokeWidth={2} strokeDasharray="4 4" />
        ))}
        <Circle cx={198} cy={258} r={12.5} fill={L.surface} stroke={L.textMuted} strokeWidth={2} />
        <Path d="M192.5 256h11v7h-11z M198 256v7 M191.5 253h13v3h-13z" stroke={L.textMuted} strokeWidth={1.6} fill="none" />
        <Rect x={46} y={282} width={116} height={8} rx={4} fill={L.stampEmpty} />
      </G>
      {/* The gold discount card with the gift and the % badge. */}
      <G transform="rotate(8 300 230)">
        <Rect x={228} y={178} width={152} height={100} rx={18} fill={L.accent} />
        <Circle cx={260} cy={211} r={17} fill={L.text} />
        <Path d="M252 209h16v10h-16z M260 209v10 M251 205h18v4h-18z" stroke={L.accent} strokeWidth={1.8} fill="none" />
        <Rect x={288} y={201} width={68} height={9} rx={4.5} fill={L.text} />
        <Rect x={288} y={219} width={40} height={8} rx={4} fill={L.onAccentSoftMuted} fillOpacity={0.6} />
        <Circle cx={350} cy={254} r={14} fill={L.text} />
        <Path d="M344.5 259.5l11-11 M346 249.5h.01 M354.5 258h.01" stroke={L.accent} strokeWidth={2.6} strokeLinecap="round" />
      </G>
    </>
  );
}

function StaffLogin() {
  return (
    <>
      <Spark x={212} y={200} />
      <Spark x={356} y={222} s={4} />
      {/* The counter. */}
      <Rect x={-400} y={262} width={1190} height={80} fill={D.hairline} />
      <Rect x={-400} y={262} width={1190} height={8} fill={D.stampEmpty} />
      {/* The staff phone, reading a code. */}
      <G transform="rotate(-8 130 220)">
        <Rect x={70} y={120} width={124} height={212} rx={22} fill={D.background} stroke={D.stampEmpty} strokeWidth={3} />
        <Rect x={82} y={134} width={100} height={150} rx={12} fill={D.hairline} />
        {[
          'M94 160v-12h12',
          'M158 148h12v12',
          'M94 258v12h12',
          'M158 270h12v-12',
        ].map((d) => (
          <Path key={d} d={d} stroke={D.scanGuide} strokeWidth={4} strokeLinecap="round" fill="none" />
        ))}
        {[0, 1, 2, 3].flatMap((r) =>
          [0, 1, 2, 3].map((c) =>
            (r + c) % 3 === 1 ? null : <Rect key={`${r}-${c}`} x={108 + c * 13} y={180 + r * 13} width={11} height={11} rx={1.5} fill={L.surface} />,
          ),
        )}
        <Path d="M90 210h84" stroke={D.scanGuide} strokeWidth={3} strokeLinecap="round" />
        <Rect x={112} y={300} width={42} height={14} rx={7} fill={L.primary} />
      </G>
      {/* The customer's card on the counter. */}
      <G transform="rotate(7 290 250)">
        <Rect x={234} y={206} width={116} height={78} rx={14} fill={L.background} />
        <Circle cx={262} cy={245} r={15} fill={SHOPS['#7A4A2B']} />
        <Rect x={286} y={236} width={50} height={8} rx={4} fill={L.text} />
        <Rect x={286} y={252} width={32} height={7} rx={3.5} fill={L.stampEmpty} />
      </G>
    </>
  );
}

/** The next steps: the phone that got the SMS (code), or the card that will carry the name (name). */
function SmallScene({ scene }: { scene: 'code' | 'name' }) {
  return (
    <>
      <Circle cx={210} cy={150} r={10} fill={L.onPrimary} fillOpacity={0.75} />
      <Circle cx={228} cy={206} r={6} fill={L.onPrimary} fillOpacity={0.55} />
      {scene === 'code' ? (
        <G transform="rotate(7 290 200)">
          <Rect x={252} y={108} width={92} height={190} rx={18} fill={L.background} />
          <Rect x={262} y={140} width={66} height={38} rx={12} fill={L.primary} />
          {[0, 1, 2].map((i) => (
            <Circle key={i} cx={280 + i * 15} cy={159} r={4.5} fill={L.onPrimary} />
          ))}
          <Rect x={264} y={190} width={42} height={7} rx={3.5} fill={L.textMuted} fillOpacity={0.6} />
        </G>
      ) : (
        <G transform="rotate(-6 300 190)">
          <Rect x={236} y={128} width={140} height={92} rx={16} fill={L.background} />
          <Circle cx={266} cy={160} r={16} fill={L.primary} />
          <Rect x={292} y={152} width={64} height={9} rx={4.5} fill={L.text} />
          <Rect x={292} y={170} width={40} height={7} rx={3.5} fill={L.stampEmpty} />
          <Rect x={254} y={196} width={104} height={7} rx={3.5} fill={L.stampEmpty} />
        </G>
      )}
    </>
  );
}

/** Each scene's box in its drawing: what must always be seen, shown whole at any size. */
const VIEW_BOX: Record<ArtScene, Record<ArtVariant, string>> = {
  login: { customer: '0 108 390 202', staff: '0 112 390 212' },
  code: { customer: '0 96 390 154', staff: '0 96 390 154' },
  name: { customer: '0 112 390 128', staff: '0 112 390 128' },
};

/**
 * The green header art of the sign-in page (three shop fronts, a stamp card, the gold card with the
 * gift and the % badge, soft rings), its dark staff version (the till phone reading a code), and the
 * smaller art of the code and name steps. Decorative and hidden from screen readers. It fills its
 * parent: soft rings behind everything, and the drawing under `top` (the controls drawn over the art),
 * shown whole, scaled to fit and anchored at the bottom. On a short screen it is smaller, never cut.
 */
export function LoginArt({ variant, scene = 'login', top = 0 }: { variant: ArtVariant; scene?: ArtScene; top?: number }) {
  const login = scene === 'login';
  return (
    <View
      testID={login ? `login-art-${variant}` : `step-art-${variant}`}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
    >
      <Svg style={StyleSheet.absoluteFill} viewBox="0 0 390 260" preserveAspectRatio="xMaxYMin slice">
        <Rings cx={330} cy={64} ink={variant === 'staff' ? D.text : L.onPrimary} />
      </Svg>
      <View style={[styles.drawing, { top }]}>
        <Svg width="100%" height="100%" viewBox={VIEW_BOX[scene][variant]} preserveAspectRatio="xMidYMax meet">
          {login ? variant === 'staff' ? <StaffLogin /> : <CustomerLogin /> : <SmallScene scene={scene} />}
        </Svg>
      </View>
    </View>
  );
}

/** "Mod casier" on the staff art: a green-tinted pill. Decorative here; the page title says the same. */
export function ModeBadge({ label }: { label: string }) {
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[styles.badge, { backgroundColor: D.primarySoft }]}
    >
      <Icon name="users" color={D.primaryInk} size={16} />
      <Text variant="label" maxFontSizeMultiplier={1.3} style={{ color: D.primaryInk }}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  drawing: { position: 'absolute', right: 0, bottom: 0, left: 0 },
  badge: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
});
