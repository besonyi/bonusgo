import type { ColorValue } from 'react-native';
import Svg, { Path } from 'react-native-svg';

type Props = { name: 'check' | 'alert' | 'torch'; color: ColorValue; size?: number };

const PATHS = {
  check: ['M5 12.5l4.5 4.5L19 7.5'],
  alert: ['M12 7.5v6', 'M12 17.2v.1'],
  torch: ['M8 3.5h8v3.2l-2 3.3v9a1.5 1.5 0 0 1-1.5 1.5h-1A1.5 1.5 0 0 1 10 19v-9L8 6.7V3.5z', 'M8 6.7h8', 'M12 12.5v2'],
} as const;

/** Small glyphs in the tab icons' hand: 24 grid, round caps. Decorative; the control or text beside them is the label. */
export function Icon({ name, color, size = 24 }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden importantForAccessibility="no">
      {PATHS[name].map((d) => (
        <Path key={d} d={d} stroke={color} strokeWidth={name === 'torch' ? 1.8 : 2.6} strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </Svg>
  );
}
