import { fullQrSize } from './fullQrSize';

// The rule from before the restyle: as wide as the screen less 24 a side, at most 360, at most 60% of the height.
test.each([
  [320, 568, 272],
  [320, 700, 272],
  [390, 844, 342],
  [412, 915, 360],
  [768, 1024, 360],
])('at %i x %i the full-screen code is %i', (width, height, size) => {
  expect(fullQrSize(width, height)).toBe(size);
});

test('a short screen limits it by height', () => {
  expect(fullQrSize(390, 400)).toBe(240);
});
