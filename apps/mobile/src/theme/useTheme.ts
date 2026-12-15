import { createContext, useContext } from 'react';
import { useColorScheme } from 'react-native';
import { palettes, radius, spacing, typography, type Colors } from './tokens';

export type Scheme = 'light' | 'dark';

export type Theme = {
  scheme: Scheme;
  colors: Colors;
  spacing: typeof spacing;
  radius: typeof radius;
  typography: typeof typography;
};

const ForcedScheme = createContext<Scheme | null>(null);

/** Pins a subtree to one scheme, e.g. the full-screen QR, which is always dark on white. */
export const SchemeOverride = ForcedScheme.Provider;

export function useTheme(): Theme {
  const forced = useContext(ForcedScheme);
  const system = useColorScheme() === 'dark' ? 'dark' : 'light';
  const scheme = forced ?? system;
  return { scheme, colors: palettes[scheme], spacing, radius, typography };
}
