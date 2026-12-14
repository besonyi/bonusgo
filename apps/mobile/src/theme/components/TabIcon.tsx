import type { ColorValue } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

type Props = { name: 'cards' | 'scan' | 'profile'; color: ColorValue; size: number };

/** Tab bar icons on a 24 grid with a 2 pt round stroke, in the hand of `Icon`. */
export function TabIcon({ name, color, size }: Props) {
  const line = { stroke: color, strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden importantForAccessibility="no">
      {name === 'cards' ? (
        <>
          <Rect x={2} y={5} width={20} height={14} rx={2} {...line} />
          <Path d="M2 10h20" {...line} />
        </>
      ) : name === 'scan' ? (
        <Path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 12h10" {...line} />
      ) : (
        <>
          <Circle cx={12} cy={8} r={4} {...line} />
          <Path d="M4 21a8 8 0 0 1 16 0" {...line} />
        </>
      )}
    </Svg>
  );
}
