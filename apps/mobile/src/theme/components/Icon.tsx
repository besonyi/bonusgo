import type { ColorValue } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

export type IconName = 'check' | 'alert' | 'torch' | 'qr' | 'gift' | 'chevronDown' | 'chevronUp' | 'chevronLeft' | 'minus' | 'plus';

const PATHS: Record<IconName, readonly string[]> = {
  check: ['M5 12.5l4.5 4.5L19 7.5'],
  alert: ['M12 7.5v6', 'M12 17.2v.1'],
  torch: ['M8 3.5h8v3.2l-2 3.3v9a1.5 1.5 0 0 1-1.5 1.5h-1A1.5 1.5 0 0 1 10 19v-9L8 6.7V3.5z', 'M8 6.7h8', 'M12 12.5v2'],
  qr: ['M14 14h3v3h-3z', 'M20 14v.01', 'M14 20h.01', 'M17 20h4v-3'],
  chevronDown: ['M6 9.5l6 6 6-6'],
  chevronUp: ['M6 14.5l6-6 6 6'],
  chevronLeft: ['M14.5 6l-6 6 6 6'],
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

const STROKE: Partial<Record<IconName, number>> = { check: 2.6, alert: 2.6, torch: 1.8 };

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
