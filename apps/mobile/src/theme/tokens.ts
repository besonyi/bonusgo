import type { TextStyle } from 'react-native';

/** Contrast ratios (WCAG) are noted where a pair is used for text or field edges. See README.md. */
export const palettes = {
  light: {
    background: '#F4F2ED', // ticket paper
    surface: '#FFFFFF',
    text: '#1C1A22', // 15.4:1 on background
    textMuted: '#5E5A68', // 6.0:1 on background
    border: '#857F91', // field edge, 3.5:1 on background
    hairline: '#E3DFD8', // decorative only
    primary: '#4E2A9A', // stamp ink
    onPrimary: '#FFFFFF', // 9.9:1
    primaryPressed: '#3E1F80',
    primarySoft: '#ECE6F7', // selected segment; primary on it 8.1:1
    danger: '#B42318', // 5.9:1 on background
    disabled: '#E4E1EA',
    onDisabled: '#625E6B', // 4.9:1
  },
  dark: {
    background: '#15131A',
    surface: '#1F1C26',
    text: '#F2EFF7', // 16.2:1
    textMuted: '#ABA5B7', // 7.7:1
    border: '#7A748C', // 4.1:1 on background
    hairline: '#2E2A36',
    primary: '#B9A3F5',
    onPrimary: '#1A1030', // 8.3:1
    primaryPressed: '#A58BEF',
    primarySoft: '#2D2543', // primary on it 6.6:1
    danger: '#FF8A80', // 8.1:1
    disabled: '#2A2731',
    onDisabled: '#9590A1', // 4.7:1
  },
} as const;

export type Colors = { [K in keyof (typeof palettes)['light']]: string };

/** 4-point scale. */
export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;

export const radius = { sm: 8, md: 12, lg: 20, pill: 999 } as const;

/** Minimum touch target in points. */
export const touchTarget = 44;

/** System font throughout. Sizes scale with the user's font-size setting. */
export const typography = {
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.3 },
  body: { fontSize: 17, lineHeight: 24, fontWeight: '400' },
  bodyStrong: { fontSize: 17, lineHeight: 24, fontWeight: '600' },
  heading: { fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.2 },
  label: { fontSize: 15, lineHeight: 20, fontWeight: '600' },
  caption: { fontSize: 14, lineHeight: 20, fontWeight: '400' },
  wordmark: { fontSize: 20, lineHeight: 24, fontWeight: '800', letterSpacing: -0.4 },
  /** The till: the +1 button and the customer's `7/10`, readable at arm's length. */
  hero: { fontSize: 34, lineHeight: 40, fontWeight: '700', fontVariant: ['tabular-nums'] },
  count: { fontSize: 64, lineHeight: 68, fontWeight: '700', letterSpacing: -1, fontVariant: ['tabular-nums'] },
  code: { fontSize: 30, lineHeight: 38, fontWeight: '600', letterSpacing: 10, fontVariant: ['tabular-nums'] },
} as const satisfies Record<string, TextStyle>;

export type TypographyVariant = keyof typeof typography;
