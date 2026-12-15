import appJson from '../../app.json';
import { INK_COLORS } from '@bonusgo/shared';
import { inkTones, onInk, palettes, tints, type Colors } from './tokens';

test('the native splash uses the theme background in light and dark', () => {
  const splash = appJson.expo.plugins.find(
    (plugin): plugin is [string, { backgroundColor: string; dark: { backgroundColor: string } }] =>
      Array.isArray(plugin) && plugin[0] === 'expo-splash-screen',
  );
  expect(splash?.[1].backgroundColor).toBe(palettes.light.background);
  expect(splash?.[1].dark.backgroundColor).toBe(palettes.dark.background);
});

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

type Pair = [keyof Colors, keyof Colors];

/** Every foreground drawn as text on a ground it is used on. */
const TEXT_PAIRS: Pair[] = [
  ['text', 'background'],
  ['text', 'surface'],
  ['textMuted', 'background'],
  ['textMuted', 'surface'],
  ['primaryInk', 'background'],
  ['primaryInk', 'surface'],
  ['primaryInk', 'primarySoft'],
  ['text', 'primarySoft'],
  ['onPrimary', 'primary'],
  ['onPrimaryMuted', 'primary'],
  ['onPrimary', 'primaryPressed'],
  ['onAccent', 'accent'],
  ['onAccentSoft', 'accentSoft'],
  ['onAccentSoftMuted', 'accentSoft'],
  ['onInverse', 'inverse'],
  ['onInverse', 'inversePressed'],
  ['danger', 'background'],
  ['danger', 'surface'],
  ['onDisabled', 'disabled'],
];

describe.each(['light', 'dark'] as const)('%s palette', (scheme) => {
  const colors = palettes[scheme];

  test.each(TEXT_PAIRS)('%s on %s is at least 4.5:1', (fg, bg) => {
    expect(contrast(colors[fg], colors[bg])).toBeGreaterThanOrEqual(4.5);
  });

  test('field edges are at least 3:1 on the page and on cards', () => {
    expect(contrast(colors.border, colors.background)).toBeGreaterThanOrEqual(3);
    expect(contrast(colors.border, colors.surface)).toBeGreaterThanOrEqual(3);
    expect(contrast(colors.primaryInk, colors.surface)).toBeGreaterThanOrEqual(3); // focused edge
  });

  test('the wordmark "Go" is at least 3:1 (large bold text) on the page and on the member card', () => {
    expect(contrast(colors.wordmarkAccent, colors.background)).toBeGreaterThanOrEqual(3);
    expect(contrast(colors.accent, colors.primary)).toBeGreaterThanOrEqual(3);
  });

  test('a control on the sign-in art keeps white text at 4.5:1 on both grounds of the art', () => {
    const veil = /rgba\(0, 0, 0, ([\d.]+)\)/.exec(colors.artControl);
    expect(veil).not.toBeNull();
    const alpha = Number(veil?.[1]);
    const over = (hex: string) =>
      '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - alpha)).toString(16).padStart(2, '0')).join('');
    // The art is the same in both schemes: the green for customers, the dark surface for staff.
    for (const ground of [palettes.light.primary, palettes.dark.surface]) {
      expect(contrast('#FFFFFF', over(ground))).toBeGreaterThanOrEqual(4.5);
      expect(contrast('#FFFFFF', ground)).toBeGreaterThanOrEqual(4.5); // the wordmark and the white on the art itself
    }
    // The staff "Mod casier" badge.
    expect(contrast(palettes.dark.primaryInk, palettes.dark.primarySoft)).toBeGreaterThanOrEqual(4.5);
  });

  test('the camera hint keeps light text at 4.5:1 on the scrim, even over a white picture', () => {
    const veil = /rgba\((\d+), (\d+), (\d+), ([\d.]+)\)/.exec(colors.scrim);
    expect(veil).not.toBeNull();
    const [r, g, b, a] = (veil ?? []).slice(1).map(Number);
    const over = (base: number) => [r, g, b].map((c) => Math.round(c * a + base * (1 - a)).toString(16).padStart(2, '0'));
    for (const base of [255, 0]) expect(contrast(palettes.dark.text, '#' + over(base).join(''))).toBeGreaterThanOrEqual(4.5);
  });

  test('every initial is at least 4.5:1 on its tint', () => {
    for (const { tint, ink } of Object.values(tints[scheme])) expect(contrast(ink, tint)).toBeGreaterThanOrEqual(4.5);
  });

  test('every business colour has a tone here; the letter on it is 4.5:1 and the tone is 3:1 on the card', () => {
    expect(Object.keys(inkTones[scheme]).sort()).toEqual([...INK_COLORS].sort());
    for (const ink of Object.values(inkTones[scheme])) {
      expect(contrast(onInk[scheme], ink)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(ink, colors.surface)).toBeGreaterThanOrEqual(3);
    }
  });
});
