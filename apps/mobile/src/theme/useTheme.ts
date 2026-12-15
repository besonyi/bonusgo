import { createContext, useContext } from 'react';
import { useColorScheme } from 'react-native';
import { palettes, radius, spacing, tints, typography, type Colors, type Tint } from './tokens';

export type Scheme = 'light' | 'dark';

export type Theme = {
  scheme: Scheme;
  colors: Colors;
  spacing: typeof spacing;
  radius: typeof radius;
  typography: typeof typography;
  /** The tinted square behind a business's initial, by category; unknown categories get the green. */
  tintFor: (category: string) => Tint;
};

const ForcedScheme = createContext<Scheme | null>(null);

/** Pins a subtree to one scheme, e.g. the full-screen QR, which is always the light one. */
export const SchemeOverride = ForcedScheme.Provider;

export function useTheme(): Theme {
  const forced = useContext(ForcedScheme);
  const system = useColorScheme() === 'dark' ? 'dark' : 'light';
  const scheme = forced ?? system;
  const schemeTints: Record<string, Tint> = tints[scheme];
  return { scheme, colors: palettes[scheme], spacing, radius, typography, tintFor: (category) => schemeTints[category] ?? schemeTints.other };
}
