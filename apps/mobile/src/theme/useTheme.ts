import { createContext, useContext } from 'react';
import { useColorScheme } from 'react-native';
import { inkTones, onInk, palettes, radius, spacing, tints, typography, type Colors, type Tint } from './tokens';

export type Scheme = 'light' | 'dark';

export type Theme = {
  scheme: Scheme;
  colors: Colors;
  spacing: typeof spacing;
  radius: typeof radius;
  typography: typeof typography;
  /** The tinted square behind a business's initial, by category; unknown categories get the green. */
  tintFor: (category: string) => Tint;
  /** A business's card colour as drawn in this scheme (`ink`) and the colour that sits on it (`on`). */
  inkFor: (inkColor: string) => { ink: string; on: string };
};

const ForcedScheme = createContext<Scheme | null>(null);

/** Pins a subtree to one scheme, e.g. the full-screen QR, which is always the light one. */
export const SchemeOverride = ForcedScheme.Provider;

export function useTheme(): Theme {
  const forced = useContext(ForcedScheme);
  const system = useColorScheme() === 'dark' ? 'dark' : 'light';
  const scheme = forced ?? system;
  const schemeTints: Record<string, Tint> = tints[scheme];
  const schemeInks: Record<string, string> = inkTones[scheme];
  const colors = palettes[scheme];
  return {
    scheme,
    colors, spacing, radius, typography, tintFor: (category) => schemeTints[category] ?? schemeTints.other,
    inkFor: (inkColor) => ({ ink: schemeInks[inkColor] ?? colors.primary, on: schemeInks[inkColor] ? onInk[scheme] : colors.onPrimary }),
  };
}
