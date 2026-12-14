import appJson from '../../app.json';
import { palettes } from './tokens';

test('the native splash uses the theme background in light and dark', () => {
  const splash = appJson.expo.plugins.find(
    (plugin): plugin is [string, { backgroundColor: string; dark: { backgroundColor: string } }] =>
      Array.isArray(plugin) && plugin[0] === 'expo-splash-screen',
  );
  expect(splash?.[1].backgroundColor).toBe(palettes.light.background);
  expect(splash?.[1].dark.backgroundColor).toBe(palettes.dark.background);
});
