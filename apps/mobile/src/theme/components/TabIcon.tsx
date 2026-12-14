import type { ColorValue } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

type Props = { name: 'cards' | 'profile'; color: ColorValue; size: number };

/** Tab bar icons, drawn on a 24 grid with a 1.8 stroke. The cards icon is a ticket with punched holes. */
export function TabIcon({ name, color, size }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden importantForAccessibility="no">
      {name === 'cards' ? (
        <>
          <Rect x={2.75} y={5.75} width={18.5} height={12.5} rx={2.5} stroke={color} strokeWidth={1.8} />
          <Circle cx={7.5} cy={12} r={1.9} fill={color} />
          <Circle cx={12} cy={12} r={1.9} fill={color} />
          <Circle cx={16.5} cy={12} r={1.6} stroke={color} strokeWidth={1.4} />
        </>
      ) : (
        <>
          <Circle cx={12} cy={8.5} r={3.6} stroke={color} strokeWidth={1.8} />
          <Path d="M4.8 19.5c1.3-3.3 4-5.1 7.2-5.1s5.9 1.8 7.2 5.1" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
        </>
      )}
    </Svg>
  );
}
