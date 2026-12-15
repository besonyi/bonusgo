import type { ColorValue } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

export type IconName =
  | 'check'
  | 'alert'
  | 'torch'
  | 'qr'
  | 'gift'
  | 'chevronDown'
  | 'chevronUp'
  | 'chevronLeft'
  | 'chevronRight'
  | 'minus'
  | 'plus'
  | 'globe'
  | 'document'
  | 'logout'
  | 'refresh'
  | 'users'
  | 'card'
  | 'keypad'
  | 'wifiOff'
  | 'camera'
  | 'cameraOff';

const PATHS: Record<IconName, readonly string[]> = {
  check: ['M5 12.5l4.5 4.5L19 7.5'],
  alert: ['M12 7.5v6', 'M12 17.2v.1'],
  torch: ['M8 3.5h8v3.2l-2 3.3v9a1.5 1.5 0 0 1-1.5 1.5h-1A1.5 1.5 0 0 1 10 19v-9L8 6.7V3.5z', 'M8 6.7h8', 'M12 12.5v2'],
  qr: ['M14 14h3v3h-3z', 'M20 14v.01', 'M14 20h.01', 'M17 20h4v-3'],
  chevronDown: ['M6 9.5l6 6 6-6'],
  chevronUp: ['M6 14.5l6-6 6 6'],
  chevronLeft: ['M14.5 6l-6 6 6 6'],
  chevronRight: ['M9.5 6l6 6-6 6'],
  globe: ['M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z', 'M3 12h18', 'M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z'],
  document: ['M7 3h7l4 4v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z', 'M14 3v4h4', 'M9 12h6', 'M9 16h6'],
  logout: ['M10 4H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h4', 'M14 8l4 4-4 4', 'M18 12H9'],
  refresh: ['M4.5 12a7.5 7.5 0 1 0 2.2-5.3', 'M4.5 4.5v4h4'],
  users: ['M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z', 'M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6', 'M16 4.3a3.5 3.5 0 0 1 0 6.4', 'M18 14.4c1.8.9 3 2.9 3 5.6'],
  card: ['M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', 'M3 10h18'],
  keypad: ['M6 6h.01', 'M12 6h.01', 'M18 6h.01', 'M6 12h.01', 'M12 12h.01', 'M18 12h.01', 'M6 18h.01', 'M12 18h.01', 'M18 18h.01'],
  wifiOff: ['M3 3l18 18', 'M8.5 16.5a5 5 0 0 1 7 0', 'M5 13a10 10 0 0 1 5-2.7', 'M14.5 10.4A10 10 0 0 1 19 13', 'M2 9.5a15 15 0 0 1 4.3-2.8', 'M10.7 5.1A15 15 0 0 1 22 9.5', 'M12 20h.01'],
  camera: ['M9 4.5h6l1.5 2H19a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2h2.5z', 'M15.5 13a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0z'],
  cameraOff: ['M3 3l18 18', 'M9 4.5h6l1.5 2H19a2 2 0 0 1 2 2v9', 'M17.5 19.5H5a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2h1.5', 'M9.5 10.5a3.5 3.5 0 0 0 4.9 4.9'],
  minus: ['M6 12h12'],
  plus: ['M12 6v12', 'M6 12h12'],
  gift: ['M12 8v13', 'M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7', 'M7.5 8a2.5 2.5 0 0 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 0 1 0 5'],
};

/** The three finder squares of the QR glyph. */
const QR_SQUARES = [
  [3, 3],
  [14, 3],
  [3, 14],
] as const;

const STROKE: Partial<Record<IconName, number>> = { check: 2.6, alert: 2.6, torch: 1.8, keypad: 2.8 };

/** Small glyphs on a 24 grid with round caps and a 2 pt stroke. Decorative; the control or text beside them is the label. */
export function Icon({ name, color, size = 24 }: { name: IconName; color: ColorValue; size?: number }) {
  const strokeWidth = STROKE[name] ?? 2;
  const line = { stroke: color, strokeWidth, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden importantForAccessibility="no">
      {name === 'qr' ? QR_SQUARES.map(([x, y]) => <Rect key={`${x}-${y}`} x={x} y={y} width={7} height={7} rx={1} {...line} />) : null}
      {name === 'gift' ? <Rect x={3} y={8} width={18} height={4} rx={1} {...line} /> : null}
      {PATHS[name].map((d) => (
        <Path key={d} d={d} {...line} />
      ))}
    </Svg>
  );
}
