import type { TextStyle } from 'react-native';

/**
 * Contrast ratios (WCAG 2.x) are noted where a pair is used for text or a field edge; see README.md.
 * Text pairs are at least 4.5:1, field edges at least 3:1. Pairs marked "decorative" carry no meaning
 * that is not also said in text.
 */
export const palettes = {
  light: {
    background: '#F5F4EF', // warm off-white ground
    surface: '#FFFFFF',
    text: '#16181D', // 16.1:1 on background, 17.8:1 on surface
    textMuted: '#5E636E', // 5.5:1 on background, 6.0:1 on surface
    border: '#80858F', // field edge: 3.4:1 on background, 3.7:1 on surface
    hairline: '#E4E2DA', // decorative only
    /** The one green: member card, primary actions, earned stamps. */
    primary: '#0B6E4F',
    onPrimary: '#FFFFFF', // 6.3:1
    onPrimaryMuted: '#CFE6DD', // 4.8:1 on primary
    primaryPressed: '#084C37', // onPrimary 10.0:1
    primarySoft: '#E3ECE5', // selected row, pressed quiet action; primaryInk on it 5.2:1
    /** Green as text or a line on the page (active tab, text actions, focused field). */
    primaryInk: '#0B6E4F', // 5.7:1 on background, 6.3:1 on surface
    /** Gold: only for "reward ready". */
    accent: '#F2B544',
    onAccent: '#16181D', // 9.7:1
    accentSoft: '#FFF1D6',
    onAccentSoft: '#16181D', // 15.9:1
    onAccentSoftMuted: '#5B4A22', // 7.7:1
    /** "Go" of the wordmark on the page; large bold text, 4.0:1 on background (3:1 needed). */
    wordmarkAccent: '#A66D0C',
    /** The dark action ("show code", "scan next"). */
    inverse: '#16181D',
    onInverse: '#FFFFFF', // 17.8:1
    inversePressed: '#33363E',
    danger: '#B42318', // 6.0:1 on background, 6.6:1 on surface
    disabled: '#E8E6DF',
    onDisabled: '#5E636E', // 4.8:1
    stampEmpty: '#CFCBBE', // empty stamp outline, decorative (the count is the text)
    /** Over the live camera picture (always dark): the hint strip and the torch. */
    scrim: 'rgba(17, 18, 22, 0.72)',
    scanGuide: '#4FD1A0', // the corner guides on the camera picture
    /**
     * A control on the sign-in art (language switch, back button): a dark veil over the art's ground,
     * the green or the staff near-black, with white on it (9.6:1 on the green, 18.3:1 on the staff ground).
     */
    artControl: 'rgba(0, 0, 0, 0.28)',
  },
  dark: {
    background: '#111216',
    surface: '#1B1D22',
    text: '#F2F1EC', // 16.6:1 on background, 14.9:1 on surface
    textMuted: '#A7ABB3', // 8.1:1 on background, 7.3:1 on surface
    border: '#7A7F8A', // field edge: 4.7:1 on background, 4.2:1 on surface
    hairline: '#2A2D33',
    primary: '#0B6E4F', // the same green: white on it 6.3:1, gold "Go" on it 3.4:1
    onPrimary: '#FFFFFF',
    onPrimaryMuted: '#CFE6DD', // 4.8:1
    primaryPressed: '#0A5C42', // onPrimary 8.0:1
    primarySoft: '#173A2D', // primaryInk on it 6.5:1
    primaryInk: '#4FD1A0', // 9.8:1 on background, 8.8:1 on surface
    accent: '#F2B544',
    onAccent: '#16181D',
    accentSoft: '#3A2F14',
    onAccentSoft: '#F2F1EC', // 11.6:1
    onAccentSoftMuted: '#E8CF96', // 8.6:1
    wordmarkAccent: '#F2B544', // 10.2:1 on background
    inverse: '#F2F1EC',
    onInverse: '#16181D', // 15.7:1
    inversePressed: '#D9D8D2', // onInverse 12.4:1
    danger: '#FF8A80', // 8.2:1 on background, 7.4:1 on surface
    disabled: '#26292F',
    onDisabled: '#9095A0', // 4.9:1
    stampEmpty: '#4A4E57', // decorative
    scrim: 'rgba(17, 18, 22, 0.72)',
    scanGuide: '#4FD1A0',
    artControl: 'rgba(0, 0, 0, 0.28)',
  },
} as const;

export type Colors = { [K in keyof (typeof palettes)['light']]: string };

/**
 * The tinted square behind a business's initial, by category. Ink on tint is at least 6:1 in both
 * schemes. An unknown category gets the green.
 */
export const tints = {
  light: {
    coffee: { tint: '#F3E6DA', ink: '#6B3F22' }, // 7.3:1
    barber: { tint: '#E1EAF6', ink: '#1F4E8C' }, // 6.9:1
    beauty: { tint: '#F8E3EE', ink: '#8E2F5C' }, // 6.4:1
    car_wash: { tint: '#DDF1F5', ink: '#0B5E73' }, // 6.3:1
    other: { tint: '#E3ECE5', ink: '#0B6E4F' }, // 5.2:1
  },
  dark: {
    coffee: { tint: '#3A2A1E', ink: '#E9C3A3' }, // 8.4:1
    barber: { tint: '#1C2A40', ink: '#A9C4EE' }, // 8.1:1
    beauty: { tint: '#3A1E2C', ink: '#F0A9CB' }, // 8.0:1
    car_wash: { tint: '#15343B', ink: '#8FD7E6' }, // 8.2:1
    other: { tint: '#173A2D', ink: '#7FD8B4' }, // 7.4:1
  },
} as const;

export type Tint = { tint: string; ink: string };

/**
 * A business's card colour (`INK_COLORS`, picked by the owner) as drawn: the badge, filled stamps,
 * the discount track. In light mode the colour itself, with white on it (at least 5.0:1); in dark
 * mode a lighter tone of it that reads on the near-black surface (at least 5.5:1 on `surface`),
 * with the dark ground colour on it. Keys are the `INK_COLORS` values.
 */
export const inkTones = {
  light: {
    '#7A4A2B': '#7A4A2B', // white on it 7.6:1
    '#2F4BA8': '#2F4BA8', // 7.3:1
    '#B03A6E': '#B03A6E', // 5.6:1
    '#0E7490': '#0E7490', // 5.4:1
    '#5B6B1F': '#5B6B1F', // 5.7:1
    '#6D3FA0': '#6D3FA0', // 7.6:1
    '#B4471F': '#B4471F', // 5.3:1
    '#16181D': '#16181D', // 17.8:1
  },
  dark: {
    '#7A4A2B': '#D9A47E',
    '#2F4BA8': '#94ABF2',
    '#B03A6E': '#EE92BC',
    '#0E7490': '#6CCBE3',
    '#5B6B1F': '#BACB72',
    '#6D3FA0': '#C3A2F2',
    '#B4471F': '#F2A07C',
    '#16181D': '#F2F1EC',
  },
} as const;

/** What sits on a business colour: white in light mode, the dark ground in dark mode. */
export const onInk = { light: '#FFFFFF', dark: '#111216' } as const;

/** 4-point scale. */
export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 32, xxxl: 48 } as const;

/** sm: chips and small tiles; md: buttons and fields; lg: card rows; xl: the member card and the till. */
export const radius = { sm: 10, md: 14, lg: 20, xl: 24, pill: 999 } as const;

/** Minimum touch target in points. */
export const touchTarget = 44;

/**
 * Manrope, loaded in the root layout (`useFontsReady`) while the splash is up. Each weight is its
 * own family, so styles name the family and do not set `fontWeight`: on Android a weight on top of
 * a single-weight custom family can be faked (drawn bolder still). If Manrope fails to load, or
 * takes longer than `FONT_WAIT_MS`, an unknown family falls back to the system face at its regular
 * weight, so headings and labels lose their boldness until the font arrives. Sizes follow the
 * user's text size.
 */
export const fonts = {
  medium: 'Manrope_500Medium',
  semibold: 'Manrope_600SemiBold',
  bold: 'Manrope_700Bold',
  extrabold: 'Manrope_800ExtraBold',
} as const;

export const typography = {
  title: { fontFamily: fonts.extrabold, fontSize: 28, lineHeight: 34, letterSpacing: -0.56 },
  heading: { fontFamily: fonts.extrabold, fontSize: 22, lineHeight: 28, letterSpacing: -0.3 },
  body: { fontFamily: fonts.medium, fontSize: 16, lineHeight: 24 },
  bodyStrong: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 22 },
  label: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 20 },
  caption: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 19 },
  wordmark: { fontFamily: fonts.extrabold, fontSize: 22, lineHeight: 28, letterSpacing: -0.44 },
  /** The till: the +1 button and the customer's `7/10`, readable at arm's length. */
  hero: { fontFamily: fonts.extrabold, fontSize: 34, lineHeight: 40, fontVariant: ['tabular-nums'] },
  count: { fontFamily: fonts.extrabold, fontSize: 64, lineHeight: 70, letterSpacing: -1.5, fontVariant: ['tabular-nums'] },
  code: { fontFamily: fonts.bold, fontSize: 30, lineHeight: 38, letterSpacing: 10, fontVariant: ['tabular-nums'] },
} as const satisfies Record<string, TextStyle>;

export type TypographyVariant = keyof typeof typography;
