import { useColorScheme } from 'react-native';
import { palettes, radius, spacing, typography, type Colors } from './tokens';

export type Theme = {
  scheme: 'light' | 'dark';
  colors: Colors;
  spacing: typeof spacing;
  radius: typeof radius;
  typography: typeof typography;
};

export function useTheme(): Theme {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  return { scheme, colors: palettes[scheme], spacing, radius, typography };
}
